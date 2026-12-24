import { type LearningEvent, PART_IDS } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { nextStop, READY_FOR_TEST } from './next'

const answered = (i: number, source: LearningEvent['source'] = 'quiz'): LearningEvent => ({
  type: 'word-answered',
  partId: PART_IDS[i] as (typeof PART_IDS)[number],
  correct: true,
  attempt: 1,
  source,
  at: i,
})

describe('nextStop', () => {
  it('starts with the car, then practice, then the test', () => {
    expect(nextStop([])).toBe('explore')
    expect(nextStop([answered(0, 'explore')])).toBe('quiz')
    expect(nextStop([answered(0)])).toBe('quiz')
    const lots = Array.from({ length: READY_FOR_TEST }, (_, i) => answered(i))
    expect(nextStop(lots)).toBe('drive')
  })

  it('returns to the test when that was last', () => {
    expect(nextStop([answered(0, 'drive')])).toBe('drive')
  })
})
