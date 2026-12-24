import type { LearningEvent, PartId, Report, SkillId } from '@ds/contracts'

export const PASS_MARK = 70

/** A right answer on a later try counts, but for less. */
const creditForAttempt = (attempt: number) => Math.max(0, 1 - (attempt - 1) * 0.35)

const mean = (values: number[]) =>
  values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length)

/**
 * One score per question: the best result reached, so failing twice and then
 * succeeding is not counted as three separate questions.
 */
function bestPerItem(entries: { key: string; score: number }[]): number[] {
  const best = new Map<string, number>()
  for (const { key, score } of entries) best.set(key, Math.max(best.get(key) ?? 0, score))
  return [...best.values()]
}

export function buildReport(events: LearningEvent[]): Report {
  const entries: Record<SkillId, { key: string; score: number }[]> = {
    listening: [],
    vocabulary: [],
    pronunciation: [],
    instructions: [],
  }
  const weakParts = new Map<PartId, number>()
  const weakItems = new Map<string, number>()
  const miss = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1)

  for (const event of events) {
    const scope = event.sceneId ?? event.source
    switch (event.type) {
      case 'listened':
      case 'direction-chosen': {
        const score = event.correct ? creditForAttempt(event.attempt) * 100 : 0
        const skill = event.type === 'listened' ? 'listening' : 'instructions'
        entries[skill].push({ key: `${scope}:${event.itemId}`, score })
        if (!event.correct) miss(weakItems, event.itemId)
        break
      }
      case 'part-chosen': {
        const score = event.correct ? creditForAttempt(event.attempt) * 100 : 0
        entries.vocabulary.push({ key: `${scope}:${event.expected.join('+')}`, score })
        if (!event.correct) for (const id of event.expected) miss(weakParts, id)
        break
      }
      case 'word-answered': {
        const score = event.correct ? creditForAttempt(event.attempt) * 100 : 0
        entries.vocabulary.push({ key: `${scope}:word:${event.partId}`, score })
        if (!event.correct) miss(weakParts, event.partId)
        break
      }
      case 'pronounced':
        entries.pronunciation.push({ key: event.lineId, score: event.score })
        if (event.score < PASS_MARK) miss(weakItems, event.lineId)
        break
      case 'answered':
        entries.pronunciation.push({ key: event.promptId, score: event.clarity })
        entries.instructions.push({ key: `${scope}:${event.promptId}`, score: event.meaning })
        if (event.meaning < PASS_MARK) miss(weakItems, event.promptId)
        break
    }
  }

  const skills: Report['skills'] = {
    listening: mean(bestPerItem(entries.listening)),
    vocabulary: mean(bestPerItem(entries.vocabulary)),
    pronunciation: mean(bestPerItem(entries.pronunciation)),
    instructions: mean(bestPerItem(entries.instructions)),
  }
  const overall = mean(Object.values(skills).filter((s) => s !== null))
  const worstFirst = <K>(map: Map<K, number>) =>
    [...map].sort((a, b) => b[1] - a[1]).map(([key]) => key)

  return {
    skills,
    overall,
    passed: overall !== null && overall >= PASS_MARK,
    revise: { partIds: worstFirst(weakParts), itemIds: worstFirst(weakItems) },
  }
}

/** The latest test that was taken to the end. Practice and unfinished tests do not change its result. */
export function latestTest(events: readonly LearningEvent[]) {
  const test = events.findLast((event) => event.type === 'test-finished')?.test
  if (!test) return null
  return { mode: test.mode, events: events.filter((event) => event.test?.id === test.id) }
}
