import type { LearningEvent } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { buildReport, latestTest } from './index'

const base = { at: 0, source: 'drive' } as const

describe('buildReport', () => {
  it('leaves unmeasured skills empty instead of scoring them zero', () => {
    const report = buildReport([
      { ...base, type: 'listened', itemId: 'a', correct: true, attempt: 1 },
    ])
    expect(report.skills).toEqual({
      listening: 100,
      vocabulary: null,
      pronunciation: null,
      instructions: null,
    })
    expect(report.overall).toBe(100)
  })

  it('has no result for an empty run', () => {
    expect(buildReport([])).toMatchObject({ overall: null, passed: false })
  })

  it('counts a retried question once, with less credit', () => {
    const tries: LearningEvent[] = [
      { ...base, type: 'direction-chosen', itemId: 'exit-2', correct: false, attempt: 1 },
      { ...base, type: 'direction-chosen', itemId: 'exit-2', correct: true, attempt: 2 },
    ]
    expect(buildReport(tries).skills.instructions).toBe(65)
  })

  it('scores meaning and clarity of a spoken answer separately', () => {
    const report = buildReport([
      { ...base, type: 'answered', promptId: 'brakes', meaning: 90, clarity: 50 },
    ])
    expect(report.skills).toMatchObject({ instructions: 90, pronunciation: 50 })
  })

  it('lists the most missed parts first', () => {
    const wrong = (part: 'horn' | 'clutch'): LearningEvent => ({
      ...base,
      type: 'part-chosen',
      expected: [part],
      chosen: 'ignition',
      correct: false,
      attempt: 1,
    })
    const report = buildReport([wrong('horn'), wrong('clutch'), wrong('clutch')])
    expect(report.revise.partIds).toEqual(['clutch', 'horn'])
    expect(report.passed).toBe(false)
  })
})

describe('latestTest', () => {
  it('takes the last whole test and leaves practice out', () => {
    const heard = { type: 'listened', itemId: 'a', correct: true, attempt: 1 } as const
    const first = { ...base, ...heard, test: { id: '1', mode: 'learning' } } as const
    const second = { ...base, ...heard, test: { id: '2', mode: 'test' } } as const
    const practice = { ...base, ...heard, correct: false } as const
    expect(latestTest([first, second, practice])).toEqual({ mode: 'test', events: [second] })
    expect(latestTest([practice])).toBeNull()
  })
})
