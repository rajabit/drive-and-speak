import type { SpeechProvider } from './provider'

/** Believable, repeatable scores for development and tests. Used when no keys are set. */
export const fakeSpeech: SpeechProvider = {
  kind: 'fake',
  async scorePronunciation(_audio, line) {
    const words = line.text.replace(/[^\w' -]/g, '').split(/\s+/)
    const scored = words.map((text, i) => ({ text, score: 92 - ((i * 13) % 35), phonemes: [] }))
    const total = scored.reduce((sum, word) => sum + word.score, 0)
    return { overall: Math.round(total / scored.length), words: scored }
  },
  async gradeAnswer(_audio, prompt) {
    return {
      transcript: prompt.modelAnswer,
      verdict: 'correct',
      meaning: 90,
      clarity: 80,
      metKeyPointIds: prompt.keyPoints.map((point) => point.id),
      missedKeyPointIds: [],
      feedback: 'Test score: speech services are not connected yet.',
      feedbackFa: 'نمره آزمایشی: سرویس گفتار هنوز وصل نشده است.',
    }
  },
}
