import type { SpeechProvider } from './provider'

/** Spellings with a sound Persian speakers often need to practise, so there is one to show. */
const HARD_SOUNDS: [RegExp, string][] = [
  [/^th(e|is|at)|ther/i, 'ð'],
  [/th/i, 'θ'],
  [/^wh?/i, 'w'],
  [/ng/i, 'ŋ'],
  [/^r/i, 'r'],
]

/** Believable, repeatable scores for development and tests. Used when no keys are set. */
export const fakeSpeech: SpeechProvider = {
  kind: 'fake',
  async scorePronunciation(_audio, line) {
    const words = line.text.replace(/[^\w' -]/g, '').split(/\s+/)
    const scored = words.map((text, i) => {
      const score = 92 - ((i * 13) % 35)
      const sound = HARD_SOUNDS.find(([spelling]) => spelling.test(text))
      return { text, score, phonemes: sound ? [{ ipa: sound[1], score: score - 10 }] : [] }
    })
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
