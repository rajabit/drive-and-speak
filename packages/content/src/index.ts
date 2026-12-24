import type {
  Clip,
  Line,
  Quiz,
  SafetyQuestion,
  Scene,
  SpokenPrompt,
  VocabularyItem,
} from '@ds/contracts'
import clipsData from '../data/clips.json'
import linesData from '../data/lines.json'
import promptsData from '../data/prompts.json'
import quizzesData from '../data/quizzes.json'
import safetyData from '../data/safety-questions.json'
import scene01 from '../data/scenes/01.json'
import scene02 from '../data/scenes/02.json'
import scene03 from '../data/scenes/03.json'
import scene04 from '../data/scenes/04.json'
import scene05 from '../data/scenes/05.json'
import scene06 from '../data/scenes/06.json'
import scene07 from '../data/scenes/07.json'
import scene08 from '../data/scenes/08.json'
import scene09 from '../data/scenes/09.json'
import scene10 from '../data/scenes/10.json'
import vocabularyData from '../data/vocabulary.json'

// Shapes are checked by `pnpm check:content`, so the schemas stay out of the browser bundle.
const typed = <T>(data: unknown) => data as T
const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]))

export const lines = byId(typed<Line[]>(linesData))
export const clips = byId(typed<Clip[]>(clipsData))
export const prompts = byId(typed<SpokenPrompt[]>(promptsData))
export const safetyQuestions = typed<SafetyQuestion[]>(safetyData)
export const quizzes = typed<Quiz[]>(quizzesData)
export const vocabulary = typed<VocabularyItem[]>(vocabularyData)
export const vocabularyByPart = new Map(vocabulary.map((item) => [item.partId, item]))
export const scenes = typed<Scene[]>([
  scene01,
  scene02,
  scene03,
  scene04,
  scene05,
  scene06,
  scene07,
  scene08,
  scene09,
  scene10,
]).sort((a, b) => a.number - b.number)

export function line(id: string): Line {
  const found = lines.get(id)
  if (!found) throw new Error(`Unknown line "${id}"`)
  return found
}

export const audioUrl = (lineId: string) => `/audio/${lineId}.mp3`

export type ClipUrls = { still: string; phone?: string; desktop?: string }
export function clipUrls(clip: Clip): ClipUrls {
  const base = `/video/${clip.id}`
  return clip.kind === 'still'
    ? { still: `${base}.webp` }
    : { still: `${base}.webp`, phone: `${base}.4k.mp4`, desktop: `${base}.6k.mp4` }
}
