import type { LearningEvent, PartId, Quiz } from '@ds/contracts'
import { PASS_MARK } from '@ds/scoring'

export const ROUND_SIZE = 10
/** Past this many mistakes a question is not made any more likely. */
const MISS_CAP = 3

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j] as T, result[i] as T]
  }
  return result
}

const lineOf = (quiz: Quiz) => ('lineId' in quiz ? quiz.lineId : null)

/** How often the learner got this question's part or sentence wrong. */
function misses(quiz: Quiz, events: readonly LearningEvent[]): number {
  return events.filter((event) => {
    switch (event.type) {
      case 'part-chosen':
        return !event.correct && event.expected.includes(quiz.partId)
      case 'word-answered':
        return !event.correct && event.partId === quiz.partId
      case 'pronounced':
        return event.score < PASS_MARK && event.lineId === lineOf(quiz)
      default:
        return false
    }
  }).length
}

function takeWeighted<T>(pool: { item: T; weight: number }[], random: () => number): T {
  let left = random() * pool.reduce((sum, entry) => sum + entry.weight, 0)
  let index = pool.findIndex((entry) => {
    left -= entry.weight
    return left < 0
  })
  if (index < 0) index = pool.length - 1
  return (pool.splice(index, 1)[0] as { item: T }).item
}

/**
 * The questions of one round: the types take turns, earlier mistakes are more
 * likely to come back, and a part is only repeated when there is nothing else.
 */
export function pickRound(
  quizzes: readonly Quiz[],
  events: readonly LearningEvent[],
  random: () => number = Math.random,
  size = ROUND_SIZE,
): Quiz[] {
  const pools = new Map<Quiz['type'], { item: Quiz; weight: number }[]>()
  for (const quiz of quizzes) {
    const weight = 1 + 2 * Math.min(misses(quiz, events), MISS_CAP)
    pools.set(quiz.type, [...(pools.get(quiz.type) ?? []), { item: quiz, weight }])
  }
  const types = shuffle([...pools.keys()], random)
  const round: Quiz[] = []
  const used = new Set<PartId>()
  const count = Math.min(size, quizzes.length)

  for (let turn = 0; round.length < count; turn++) {
    const pool = pools.get(types[turn % types.length] as Quiz['type']) ?? []
    if (pool.length === 0) continue
    const fresh = pool.filter((entry) => !used.has(entry.item.partId))
    const quiz = takeWeighted(fresh.length > 0 ? fresh : [...pool], random)
    pool.splice(
      pool.findIndex((entry) => entry.item === quiz),
      1,
    )
    used.add(quiz.partId)
    round.push(quiz)
  }
  return round
}

/** The answers to show for a question answered by choosing text, in random order. */
export function choicesFor(quiz: Quiz, random: () => number = Math.random): string[] {
  if (quiz.type === 'fill-gap') return shuffle([quiz.answer, ...quiz.distractors], random)
  if (quiz.type === 'name-part') return shuffle([quiz.partId, ...quiz.distractorPartIds], random)
  return []
}
