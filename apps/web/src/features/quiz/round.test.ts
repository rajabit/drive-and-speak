import type { LearningEvent, PartId, Quiz } from '@ds/contracts'
import { PART_IDS } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { shuffle } from '../../ui/shuffle'
import { choicesFor, pickRound } from './round'

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const TYPES = ['find-part', 'command', 'fill-gap', 'pronounce', 'name-part'] as const

function quiz(type: Quiz['type'], partId: PartId, id = `${type}-${partId}`): Quiz {
  const base = { id, level: 'A2' as const, partId }
  if (type === 'fill-gap')
    return { ...base, type, before: '', after: '', answer: 'a', distractors: ['b', 'c'] }
  if (type === 'name-part') return { ...base, type, distractorPartIds: ['boot', 'roof'] }
  return { ...base, type, lineId: `line-${id}` }
}

const many = TYPES.flatMap((type, t) =>
  PART_IDS.slice(t * 10, t * 10 + 10).map((partId) => quiz(type, partId)),
)

describe('pickRound', () => {
  it('takes ten different questions with every type twice', () => {
    for (let seed = 1; seed < 30; seed++) {
      const round = pickRound(many, [], seeded(seed))
      expect(new Set(round.map((q) => q.id)).size).toBe(10)
      for (const type of TYPES) expect(round.filter((q) => q.type === type)).toHaveLength(2)
    }
  })

  it('uses everything once when there are fewer than ten', () => {
    const few = [quiz('command', 'boot'), quiz('pronounce', 'horn'), quiz('command', 'roof')]
    expect(
      pickRound(few, [])
        .map((q) => q.id)
        .sort(),
    ).toEqual(few.map((q) => q.id).sort())
    expect(pickRound([], [])).toEqual([])
  })

  it('does not repeat a part while others are left', () => {
    const pool = [
      quiz('command', 'boot'),
      quiz('fill-gap', 'boot'),
      quiz('command', 'horn'),
      quiz('fill-gap', 'roof'),
    ]
    for (let seed = 1; seed < 30; seed++) {
      const round = pickRound(pool, [], seeded(seed), 2)
      expect(new Set(round.map((q) => q.partId)).size).toBe(2)
    }
  })

  it('brings back what the learner got wrong more often', () => {
    const pool = PART_IDS.slice(0, 20).map((partId) => quiz('command', partId))
    const wrong = pool[7] as Quiz
    const miss: LearningEvent = {
      type: 'part-chosen',
      expected: [wrong.partId],
      chosen: 'roof',
      correct: false,
      attempt: 1,
      source: 'quiz',
      at: 0,
    }
    const count = (events: LearningEvent[]) => {
      const random = seeded(5)
      let found = 0
      for (let i = 0; i < 500; i++) if (pickRound(pool, events, random, 2).includes(wrong)) found++
      return found
    }
    expect(count([miss, miss, miss])).toBeGreaterThan(count([]) * 2)
  })
})

describe('choices', () => {
  it('keeps every item when shuffling and leaves the original alone', () => {
    const items = [1, 2, 3, 4]
    expect(shuffle(items, seeded(3)).sort()).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4])
  })

  it('holds the answer and the distractors, not always in the same order', () => {
    const q = quiz('name-part', 'bonnet')
    const firsts = new Set<string>()
    const random = seeded(9)
    for (let i = 0; i < 50; i++) {
      const choices = choicesFor(q, random)
      expect([...choices].sort()).toEqual(['bonnet', 'boot', 'roof'])
      firsts.add(choices[0] as string)
    }
    expect(firsts.size).toBe(3)
  })
})
