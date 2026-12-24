import { describe, expect, it } from 'vitest'
import { revisions, strongestAndWeakest } from './model'

describe('revisions', () => {
  it('lists a word once however it was missed', () => {
    expect(
      revisions({ partIds: ['bonnet'], itemIds: ['command-open-bonnet', 'bonnet-lift'] }),
    ).toEqual([{ kind: 'word', partId: 'bonnet' }])
  })

  it('keeps a sentence that belongs to no part, and drops unknown ids', () => {
    const result = revisions({ partIds: [], itemIds: ['s06-second-exit', 'gone'] })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ kind: 'sentence', lineId: 's06-second-exit' })
  })
})

describe('strongestAndWeakest', () => {
  const none = { listening: null, vocabulary: null, pronunciation: null, instructions: null }

  it('ignores skills with no data', () => {
    expect(strongestAndWeakest({ ...none, vocabulary: 90, instructions: 40 })).toEqual({
      strong: 'vocabulary',
      weak: 'instructions',
    })
    expect(strongestAndWeakest({ ...none, vocabulary: 40 })).toEqual({ strong: null, weak: null })
  })
})
