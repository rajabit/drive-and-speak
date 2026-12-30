import { describe, expect, it } from 'vitest'
import type { DriveResult, LightsResult, RoundaboutResult } from '../store'
import { followed } from './followed'
import {
  driveNotes,
  junctionNotes,
  lightsNotes,
  mostUsefulFirst,
  parkingNotes,
  roundaboutNotes,
  stopNotes,
} from './notes'

const LIGHTS: LightsResult = {
  took: 'ahead',
  indicated: 'off',
  ranRed: false,
  ranAmber: false,
  waited: 'at-line',
  keptLeft: true,
}

const ROUNDABOUT: RoundaboutResult = {
  took: 2,
  indicated: 'off',
  signalledOff: true,
  gaveWay: true,
  clockwise: true,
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
  roundabout: ROUNDABOUT,
  centre: { side: 'right', forwards: true, inLines: true },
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
    expect(followed(stopped, 'left', 'pull-up', 'ahead', 2, 'right')).toEqual({
      turn: true,
      next: true,
      lights: true,
      roundabout: true,
      centre: true,
    })
    expect(followed(stopped, 'right', 'continue', 'left', 3, 'left')).toEqual({
      turn: false,
      next: false,
      lights: false,
      roundabout: false,
      centre: false,
    })
    expect(followed(CLEAN, 'left', 'continue', 'ahead', 2, 'right').next).toBe(true)
    expect(followed(CLEAN, 'left', 'pull-up', 'ahead', 2, 'right').next).toBe(false)
    const wrongSide = { ...CLEAN, stop: { ...GOOD, side: 'right' as const } }
    expect(followed(wrongSide, 'left', 'pull-up', 'ahead', 2, 'right').next).toBe(false)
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

describe('notes at the roundabout', () => {
  const notes = (result: Partial<RoundaboutResult>) => roundaboutNotes({ ...ROUNDABOUT, ...result })
  const bad = (result: Partial<RoundaboutResult>) =>
    notes(result)
      .filter((note) => !note.good)
      .map((note) => note.text)

  it('praises a good roundabout', () => {
    expect(bad({})).toEqual([])
    expect(bad({ took: 1, indicated: 'left' })).toEqual([])
    expect(bad({ took: 3, indicated: 'right' })).toEqual([])
    expect(bad({ took: 4, indicated: 'right' })).toEqual([])
  })

  it('puts going round the wrong way first', () => {
    const [first] = notes({ clockwise: false, gaveWay: false, keptLeft: false })
    expect(first).toMatchObject({ good: false, text: expect.stringContaining('clockwise') })
  })

  it('says to give way to traffic from the right', () => {
    expect(bad({ gaveWay: false })).toEqual([expect.stringContaining('from the right')])
  })

  it('judges the indicator on the way in by the exit taken', () => {
    expect(bad({ indicated: 'left' })).toEqual([expect.stringContaining('do not indicate')])
    expect(bad({ took: 1 })).toEqual([expect.stringContaining('Press Q.')])
    expect(bad({ took: 3 })).toEqual([expect.stringContaining('indicate right')])
    expect(bad({ took: 4, indicated: 'left' })).toEqual([expect.stringContaining('to go back')])
  })

  it('asks for the left indicator before leaving', () => {
    expect(bad({ signalledOff: false })).toEqual([expect.stringContaining('Before you leave')])
    expect(bad({ took: 1, indicated: 'left', signalledOff: false })).toEqual([
      expect.stringContaining('Keep the left indicator on'),
    ])
    // Already told to indicate left on the way in: not told twice.
    expect(bad({ took: 1, signalledOff: false })).toHaveLength(1)
  })
})

describe('the test centre', () => {
  it('praises good parking and says what to do next time', () => {
    const parked = { side: 'left', forwards: true, inLines: true } as const
    expect(parkingNotes(parked).every((note) => note.good)).toBe(true)
    const bad = parkingNotes({ ...parked, forwards: false, inLines: false })
    expect(bad.map((note) => note.text)).toEqual([
      expect.stringContaining('drive in forwards'),
      expect.stringContaining('inside the lines'),
    ])
    expect(bad.every((note) => !note.good)).toBe(true)
  })

  it('is not followed by somebody who never got there', () => {
    const early = { ...CLEAN, centre: null }
    expect(followed(early, 'left', 'continue', 'ahead', 2, 'right').centre).toBe(false)
  })

  it('puts missed instructions first, then things to practise', () => {
    const place = (name: string, good: boolean, noted = true) => ({
      name,
      good,
      notes: [{ good: noted, text: name }],
    })
    const sorted = mostUsefulFirst([
      place('a', true),
      place('b', true, false),
      place('c', false),
      place('d', true),
      place('e', false),
    ])
    expect(sorted.map(({ name }) => name)).toEqual(['c', 'e', 'b', 'a', 'd'])
  })
})
