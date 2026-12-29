import { describe, expect, it } from 'vitest'
import type { DriveResult, LightsResult } from '../store'
import { followed } from './followed'
import { driveNotes, junctionNotes, lightsNotes, stopNotes } from './notes'

const LIGHTS: LightsResult = {
  took: 'ahead',
  indicated: 'off',
  ranRed: false,
  ranAmber: false,
  waited: 'at-line',
  keptLeft: true,
}

const CLEAN: DriveResult = {
  took: 'left',
  indicated: 'left',
  topMph: 20,
  bumps: 0,
  gaveWay: true,
  keptLeft: true,
  stop: null,
  lights: LIGHTS,
}

describe('notes after a drive', () => {
  it('praises a clean drive', () => {
    const notes = [...junctionNotes(CLEAN), ...driveNotes(CLEAN)]
    expect(notes.every((note) => note.good)).toBe(true)
  })

  it('names the key for the indicator that was forgotten', () => {
    const [note] = junctionNotes({ ...CLEAN, took: 'right', indicated: 'off' })
    expect(note).toEqual({
      good: false,
      text: 'Next time, indicate right before you turn. Press E.',
    })
  })

  it('counts the kerb in plain words', () => {
    expect(driveNotes({ ...CLEAN, bumps: 1 }).at(-1)?.text).toContain('once')
    expect(driveNotes({ ...CLEAN, bumps: 3 }).at(-1)?.text).toContain('3 times')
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

  it('knows which instructions were followed', () => {
    const stopped = { ...CLEAN, stop: GOOD }
    expect(followed(stopped, 'left', 'pull-up', 'ahead')).toEqual({
      turn: true,
      next: true,
      lights: true,
    })
    expect(followed(stopped, 'right', 'continue', 'left')).toEqual({
      turn: false,
      next: false,
      lights: false,
    })
    expect(followed(CLEAN, 'left', 'continue', 'ahead').next).toBe(true)
    expect(followed(CLEAN, 'left', 'pull-up', 'ahead').next).toBe(false)
    const wrongSide = { ...CLEAN, stop: { ...GOOD, side: 'right' as const } }
    expect(followed(wrongSide, 'left', 'pull-up', 'ahead').next).toBe(false)
  })
})

describe('notes at the traffic lights', () => {
  it('praises a good stop, and no indicator for straight on', () => {
    expect(lightsNotes(LIGHTS).every((note) => note.good)).toBe(true)
  })

  it('says that red and amber still means stop', () => {
    const [note] = lightsNotes({ ...LIGHTS, ranRed: true })
    expect(note?.good).toBe(false)
    expect(note?.text).toContain('red and amber')
  })

  it('explains amber, even to somebody who had waited well before', () => {
    const [note] = lightsNotes({ ...LIGHTS, ranAmber: true })
    expect(note).toMatchObject({ good: false, text: expect.stringContaining('on amber') })
  })

  it('asks a driver who waited far back to come to the line', () => {
    const [note] = lightsNotes({ ...LIGHTS, waited: 'far-back' })
    expect(note).toMatchObject({ good: false, text: expect.stringContaining('white line') })
  })

  it('has nothing against a driver who came to a green light', () => {
    const [note] = lightsNotes({ ...LIGHTS, waited: null })
    expect(note).toEqual({ good: true, text: 'The light was green, so you could go.' })
  })

  it('judges the indicator by the way taken', () => {
    const indicator = (result: Partial<LightsResult>) => lightsNotes({ ...LIGHTS, ...result })[1]
    expect(indicator({ indicated: 'left' })?.text).toContain('do not indicate')
    expect(indicator({ took: 'right', indicated: 'right' })?.good).toBe(true)
    expect(indicator({ took: 'right', indicated: 'off' })?.text).toContain('Press E.')
    expect(indicator({ took: 'left', indicated: 'right' })?.text).toContain('turned left')
  })
})
