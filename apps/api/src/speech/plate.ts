import type { SpokenPrompt } from '@ds/contracts'
import type { AnswerScore } from './provider'

const NATO =
  'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar ' +
  'papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu'

/** Letter names the way a speech recogniser may spell them. */
const LETTER_NAMES: Record<string, string> = {
  A: 'alfa ay eh',
  B: 'be bee',
  C: 'cee sea see',
  D: 'dee',
  E: 'ee',
  F: 'ef eff',
  G: 'gee',
  H: 'aitch haitch',
  I: 'eye',
  J: 'jay juliett',
  K: 'kay',
  L: 'el ell',
  M: 'em',
  N: 'en',
  O: 'oh nought naught zero',
  P: 'pea pee',
  Q: 'cue queue',
  R: 'ar are',
  S: 'es ess',
  T: 'tea tee',
  U: 'ewe you',
  V: 'vee',
  W: 'whisky doubleyou doubleu',
  X: 'ex',
  Y: 'why wye',
  Z: 'zed zee',
}
const NUMBERS =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen ' +
  'sixteen seventeen eighteen nineteen'
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'
const NUMBER_SOUNDALIKES = { to: '2', too: '2', for: '4', won: '1', ate: '8' }

/** On a British plate the letter O and the number 0 look the same, so both count as either. */
const sameZero = (text: string) => text.replaceAll('O', '0')

const SPOKEN = new Map<string, string>([
  ...NATO.split(' ').map((word) => [word, sameZero((word[0] ?? '').toUpperCase())] as const),
  ...Object.entries(LETTER_NAMES).flatMap(([letter, names]) =>
    names.split(' ').map((name) => [name, sameZero(letter)] as const),
  ),
  ...NUMBERS.split(' ').map((word, i) => [word, String(i)] as const),
  ...TENS.split(' ').map((word, i) => [word, `${i + 2}0`] as const),
  ...Object.entries(NUMBER_SOUNDALIKES),
])

/**
 * Every way each spoken word could be meant. '' means it may be something other than part of the
 * plate, as in "the number is" or "B for ball".
 */
function readings(transcript: string): string[][] {
  const words = transcript
    .replace(/['’.]/g, (mark) => (mark === '.' ? ' ' : ''))
    .replace(/\bx-?\s?ray\b/gi, 'xray')
    .replace(/\bdouble[\s-]?(u|you)\b/gi, 'doubleu')
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
  const out: string[][] = []
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? ''
    const next = words[i + 1]
    const times = { double: 2, triple: 3 }[word.toLowerCase()]
    if (times && next) {
      out.push(readWord(next).map((text) => [...text].map((c) => c.repeat(times)).join('')))
      i++
      continue
    }
    const unit = next && SPOKEN.get(next.toLowerCase())
    if (TENS.split(' ').includes(word.toLowerCase()) && unit && /^[1-9]$/.test(unit)) {
      out.push([(SPOKEN.get(word.toLowerCase()) ?? '').charAt(0) + unit])
      i++
      continue
    }
    out.push(readWord(word))
  }
  return out
}

function readWord(word: string): string[] {
  const asWritten = sameZero(word.toUpperCase())
  const spoken = SPOKEN.get(word.toLowerCase())
  if (spoken) return word === word.toUpperCase() ? [spoken, asWritten] : [spoken, asWritten, '']
  // "7", "AB12", "CDE" and single letters are plate characters; ordinary words can be ignored.
  const isPlateText = word.length === 1 || word === word.toUpperCase() || /\d/.test(word)
  return isPlateText ? [asWritten] : [asWritten, '']
}

/** How many characters of the plate are wrong, missing or added in the best part of the answer. */
export function plateErrors(transcript: string, plate: string): number {
  const target = sameZero(plate.replace(/\s/g, ''))
  const missing = Array.from({ length: target.length + 1 }, (_, i) => i)
  // costs[n]: fewest mistakes with the first n characters said. Words before the plate are free.
  let costs = missing
  let best = target.length
  for (const options of readings(transcript)) {
    const results = options.map((option) => [...option].reduce(hear, costs))
    costs = costs.map((_, n) => Math.min(...results.map((result) => result[n] ?? n)))
    best = Math.min(best, costs[target.length] ?? best)
  }
  return best

  function hear(before: number[], char: string): number[] {
    const after = [0]
    for (let n = 1; n <= target.length; n++) {
      const matched = (before[n - 1] ?? 0) + (target[n - 1] === char ? 0 : 1)
      after[n] = Math.min(matched, (before[n] ?? 0) + 1, (after[n - 1] ?? 0) + 1)
    }
    return after
  }
}

const FEEDBACK = {
  correct: {
    feedback: 'You read the number plate correctly.',
    feedbackFa: 'پلاک را درست خواندید.',
  },
  partly: {
    feedback: 'Nearly right. Read it again slowly, one letter or number at a time.',
    feedbackFa: 'تقریباً درست بود. دوباره و آرام بخوانید و حرف‌ها و عددها را یکی‌یکی بگویید.',
  },
  'off-topic': {
    feedback: 'That was not the number plate. Say each letter and number, one at a time.',
    feedbackFa: 'این پلاکِ آن ماشین نبود. حرف‌ها و عددها را یکی‌یکی بگویید.',
  },
}

export function gradePlate(
  prompt: SpokenPrompt,
  plate: string,
  heard: { text: string; clarity: number },
): AnswerScore {
  const errors = plateErrors(heard.text, plate)
  const verdict = errors === 0 ? 'correct' : errors <= 3 ? 'partly' : 'off-topic'
  const ids = prompt.keyPoints.map((point) => point.id)
  return {
    transcript: heard.text,
    verdict,
    meaning: Math.round((1 - errors / plate.replace(/\s/g, '').length) * 100),
    clarity: heard.clarity,
    metKeyPointIds: verdict === 'correct' ? ids : [],
    missedKeyPointIds: verdict === 'correct' ? [] : ids,
    ...FEEDBACK[verdict],
  }
}
