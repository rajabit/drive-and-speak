import { readdirSync, readFileSync } from 'node:fs'
import type { Line, Quiz, SafetyQuestion, Scene, VocabularyItem } from '@ds/contracts'

// Read from disk: Playwright cannot import the JSON the way `@ds/content` does.
const DATA = new URL('../../packages/content/data/', import.meta.url)
const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(file, DATA), 'utf8'))

const lines = new Map(read<Line[]>('lines.json').map((item) => [item.id, item]))
export const line = (id: string) => {
  const found = lines.get(id)
  if (!found) throw new Error(`Unknown line "${id}"`)
  return found
}
export const quizzes = read<Quiz[]>('quizzes.json')
export const safetyQuestions = read<SafetyQuestion[]>('safety-questions.json')
export const scenes = readdirSync(new URL('scenes/', DATA))
  .map((file) => read<Scene>(`scenes/${file}`))
  .sort((a, b) => a.number - b.number)
export const vocabularyByPart = new Map(
  read<VocabularyItem[]>('vocabulary.json').map((item) => [item.partId, item]),
)
