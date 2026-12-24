import type { Line } from '@ds/contracts'
import type { LineScore } from './provider'

export const wordsOf = (line: Line) => line.text.replaceAll('’', "'").trim().split(/\s+/)

/** The word without the punctuation around it. */
export const bare = (word: string) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

export const nothingSaid = (words: string[]): LineScore => ({
  overall: 0,
  words: words.map((word) => ({ text: bare(word), score: 0, phonemes: [] })),
})
