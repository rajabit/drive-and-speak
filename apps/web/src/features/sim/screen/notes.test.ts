import { describe, expect, it } from 'vitest'
import { drivingNotes } from './notes'

const CLEAN = {
  took: 'left',
  indicated: 'left',
  topMph: 20,
  bumps: 0,
  gaveWay: true,
  keptLeft: true,
} as const

describe('notes after a drive', () => {
  it('praises a clean drive', () => {
    expect(drivingNotes(CLEAN).every((note) => note.good)).toBe(true)
  })

  it('names the key for the indicator that was forgotten', () => {
    const [note] = drivingNotes({ ...CLEAN, took: 'right', indicated: 'off' })
    expect(note).toEqual({
      good: false,
      text: 'Next time, indicate right before you turn. Press E.',
    })
  })

  it('counts the kerb in plain words', () => {
    expect(drivingNotes({ ...CLEAN, bumps: 1 }).at(-1)?.text).toContain('once')
    expect(drivingNotes({ ...CLEAN, bumps: 3 }).at(-1)?.text).toContain('3 times')
  })
})
