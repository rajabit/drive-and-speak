import { describe, expect, it } from 'vitest'
import { followed } from './followed'
import { drivingNotes, stopNotes } from './notes'

const CLEAN = {
  took: 'left',
  indicated: 'left',
  topMph: 20,
  bumps: 0,
  gaveWay: true,
  keptLeft: true,
  stop: null,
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

describe('notes after pulling up', () => {
  const GOOD = {
    side: 'left',
    close: true,
    onKerb: false,
    blocking: false,
    signalled: true,
  } as const

  it('praises a good stop and explains what was not safe', () => {
    expect(stopNotes(GOOD).every((note) => note.good)).toBe(true)
    const bad = stopNotes({ ...GOOD, close: false, blocking: true, signalled: false })
    expect(bad.every((note) => !note.good)).toBe(true)
  })

  it('knows whether both instructions were followed', () => {
    const stopped = { ...CLEAN, stop: GOOD }
    expect(followed(stopped, 'left', 'pull-up')).toEqual({ turn: true, next: true })
    expect(followed(stopped, 'right', 'continue')).toEqual({ turn: false, next: false })
    expect(followed(CLEAN, 'left', 'continue').next).toBe(true)
    expect(followed(CLEAN, 'left', 'pull-up').next).toBe(false)
    const wrongSide = { ...CLEAN, stop: { ...GOOD, side: 'right' as const } }
    expect(followed(wrongSide, 'left', 'pull-up').next).toBe(false)
  })
})
