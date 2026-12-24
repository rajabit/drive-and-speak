/** Checks every content file against its schema, then checks that every reference leads somewhere. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ClipSchema,
  LineSchema,
  QuizSchema,
  SafetyQuestionSchema,
  type Scene,
  type SceneNode,
  SceneSchema,
  SpokenPromptSchema,
  VocabularyItemSchema,
} from '@ds/contracts'
import type { ZodType } from 'zod'

const root = join(import.meta.dirname, '..')
const dataDir = join(root, 'packages/content/data')
const publicDir = join(root, 'apps/web/public')
/** With --media, missing audio, pictures and texts are errors instead of warnings. */
const strictMedia = process.argv.includes('--media')
const errors: string[] = []
const warnings: string[] = []

const readJson = (file: string): unknown => JSON.parse(readFileSync(join(dataDir, file), 'utf8'))

function parse<T>(schema: ZodType<T>, data: unknown, where: string): T | null {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  for (const issue of result.error.issues)
    errors.push(`${where} ${issue.path.join('.')}: ${issue.message}`)
  return null
}

function load<T>(file: string, schema: ZodType<T>): T[] {
  return (readJson(file) as unknown[])
    .map((entry, i) => parse(schema, entry, `${file}[${i}]`))
    .filter((entry) => entry !== null)
}

function index<T>(items: T[], key: (item: T) => string, where: string): Map<string, T> {
  const map = new Map<string, T>()
  for (const item of items) {
    if (map.has(key(item))) errors.push(`${where}: "${key(item)}" appears twice`)
    map.set(key(item), item)
  }
  return map
}

function need(map: Map<string, unknown>, id: string, where: string, what: string) {
  if (!map.has(id)) errors.push(`${where}: no ${what} called "${id}"`)
}

const lines = index(load('lines.json', LineSchema), (l) => l.id, 'lines.json')
const clips = index(load('clips.json', ClipSchema), (c) => c.id, 'clips.json')
const prompts = index(load('prompts.json', SpokenPromptSchema), (p) => p.id, 'prompts.json')
const vocabulary = index(
  load('vocabulary.json', VocabularyItemSchema),
  (v) => v.partId,
  'vocabulary.json',
)
const questions = index(
  load('safety-questions.json', SafetyQuestionSchema),
  (q) => q.id,
  'safety-questions.json',
)
const quizzes = index(load('quizzes.json', QuizSchema), (q) => q.id, 'quizzes.json')

for (const v of vocabulary.values()) {
  const ids = [v.wordLineId, ...v.sentenceLineIds]
  if (v.commandLineId) ids.push(v.commandLineId)
  for (const id of ids) need(lines, id, `vocabulary "${v.partId}"`, 'line')
}
for (const q of questions.values()) {
  need(lines, q.lineId, `question "${q.id}"`, 'line')
  if (q.kind === 'tell-me' && !q.promptId) errors.push(`question "${q.id}": needs a promptId`)
  if (q.promptId) need(prompts, q.promptId, `question "${q.id}"`, 'prompt')
}
for (const q of quizzes.values()) {
  const at = `quiz "${q.id}"`
  need(vocabulary, q.partId, at, 'word')
  if ('lineId' in q) need(lines, q.lineId, at, 'line')
  if (q.type === 'name-part' && new Set([q.partId, ...q.distractorPartIds]).size < 3)
    errors.push(`${at}: choices must all be different`)
  if (q.type === 'fill-gap' && new Set([q.answer, ...q.distractors]).size < 3)
    errors.push(`${at}: choices must all be different`)
}

function exits(node: SceneNode): string[] {
  switch (node.type) {
    case 'end':
      return []
    case 'random':
      return node.branches.map((b) => b.next)
    case 'result':
      return [node.passed, node.failed]
    case 'choose':
      return [node.next, ...node.options.flatMap((o) => (o.next ? [o.next] : []))]
    default:
      return [node.next]
  }
}

function checkScene(scene: Scene) {
  const where = `scene ${scene.number}`
  for (const [id, node] of Object.entries(scene.nodes)) {
    const at = `${where} "${id}"`
    for (const target of exits(node))
      if (!scene.nodes[target]) errors.push(`${at}: leads to missing node "${target}"`)
    if ('lineId' in node) need(lines, node.lineId, at, 'line')
    if (node.type === 'clip') need(clips, node.clipId, at, 'clip')
    if (node.type === 'speak') need(prompts, node.promptId, at, 'prompt')
    if (node.type === 'choose' && node.options.filter((o) => o.correct).length !== 1)
      errors.push(`${at}: needs exactly one correct option`)
    if (
      node.type === 'safety-question' &&
      ![...questions.values()].some((q) => q.kind === node.kind)
    )
      errors.push(`${at}: there are no ${node.kind} questions`)
  }

  const reached = new Set<string>()
  const queue = [scene.start]
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    const node = scene.nodes[id]
    if (reached.has(id) || !node) continue
    reached.add(id)
    queue.push(...exits(node))
  }
  if (!scene.nodes[scene.start]) errors.push(`${where}: start node "${scene.start}" is missing`)
  for (const id of Object.keys(scene.nodes))
    if (!reached.has(id)) errors.push(`${where}: nothing leads to "${id}"`)
  if (![...reached].some((id) => scene.nodes[id]?.type === 'end'))
    errors.push(`${where}: never ends`)
}

const scenes = readdirSync(join(dataDir, 'scenes'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => parse(SceneSchema, readJson(`scenes/${file}`), file))
  .filter((scene) => scene !== null)
index(scenes, (s) => String(s.number), 'scenes')
scenes.forEach(checkScene)

function reportMissing(ids: Iterable<string>, path: (id: string) => string, what: string) {
  const missing = [...ids].filter((id) => !existsSync(join(publicDir, path(id))))
  if (missing.length === 0) return
  const text = `${missing.length} ${what}, e.g. ${missing.slice(0, 3).join(', ')}`
  ;(strictMedia ? errors : warnings).push(text)
}
const unwritten = (
  JSON.stringify([lines, prompts, vocabulary].map((m) => [...m.values()])).match(/"TODO"/g) ?? []
).length
if (unwritten > 0)
  (strictMedia ? errors : warnings).push(`${unwritten} texts are still marked TODO`)
reportMissing(lines.keys(), (id) => `audio/${id}.mp3`, 'lines have no audio yet')
reportMissing(clips.keys(), (id) => `video/${id}.webp`, 'clips have no picture yet')

console.log(
  `${vocabulary.size} words, ${lines.size} lines, ${quizzes.size} quizzes, ` +
    `${questions.size} safety questions, ${scenes.length} scenes`,
)
for (const text of warnings) console.warn(`warning: ${text}`)
for (const text of errors) console.error(`error: ${text}`)
if (errors.length > 0) process.exit(1)
