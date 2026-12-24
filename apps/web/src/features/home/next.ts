import type { LearningEvent } from '@ds/contracts'

export type Stop = 'explore' | 'quiz' | 'drive'

/** This many parts practised and the test is the sensible next step. */
export const READY_FOR_TEST = 10

/** Where to send the learner, judged from what they did last. */
export function nextStop(events: readonly LearningEvent[]): Stop {
  const last = events.at(-1)
  if (!last) return 'explore'
  if (last.source === 'drive') return 'drive'
  if (last.source === 'explore') return 'quiz'
  const practised = new Set(
    events.flatMap((event) => {
      if (event.source !== 'quiz') return []
      if (event.type === 'part-chosen') return event.expected
      return event.type === 'word-answered' ? [event.partId] : []
    }),
  )
  return practised.size >= READY_FOR_TEST ? 'drive' : 'quiz'
}
