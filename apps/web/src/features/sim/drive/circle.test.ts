import { describe, expect, it } from 'vitest'
import { PLACES, ROUNDABOUT } from '../places'
import type { Exit, Indicator, Way } from '../store'
import { type Approach, ENDS, put } from './approach'
import { type Course, newCourse, watch } from './course'
import { type CarState, carAtStart, FRONT, MPH, STEP } from './physics'
import { LANE, SIDES, type Side, WAYS } from './testDriver'

/** Metres ahead of a middle and to the left of it. */
type Spot = readonly [ahead: number, left: number]
type How = { mph?: number; indicator?: Indicator; backwards?: boolean }

const QUARTER = Math.PI / 2
/** On the road of an exit, or 0 for the way in; `beside` is to the left for somebody driving out. */
const road = (exit: Exit | 0, out: number, beside = LANE): Spot => {
  const [sin, cos] = [Math.sin(exit * QUARTER), Math.cos(exit * QUARTER)]
  return [-out * cos - beside * sin, out * sin - beside * cos]
}
const wayIn = (out: number, left = LANE) => road(0, out, -left)
/** Round the middle, in quarters clockwise from the way in. */
const round = (from: number, to: number, radius = 12.5): Spot[] =>
  Array.from({ length: 41 }, (_, i) => {
    const gone = (from + ((to - from) * i) / 40) * QUARTER
    return [-radius * Math.cos(gone), radius * Math.sin(gone)]
  })

/** Drives from spot to spot at one speed, as seen from one approach. */
function drive(course: Course, at: Approach, spots: readonly Spot[], how: How = {}) {
  const { mph = 10, indicator = 'off', backwards = false } = how
  const speed = mph * MPH * (backwards ? -1 : 1)
  const from = { x: 0, z: 0 }
  const to = { x: 0, z: 0 }
  spots.slice(1).forEach((spot, i) => {
    put(from, at, ...(spots[i] as Spot))
    put(to, at, ...spot)
    const far = Math.hypot(to.x - from.x, to.z - from.z)
    const heading = Math.atan2(to.x - from.x, to.z - from.z) + (backwards ? Math.PI : 0)
    const steps = Math.ceil(far / (Math.abs(speed) * STEP))
    for (let step = 1; step <= steps; step++) {
      const share = step / steps
      const car: CarState = {
        ...carAtStart(),
        x: from.x + (to.x - from.x) * share,
        z: from.z + (to.z - from.z) * share,
        heading,
        speed,
      }
      watch(course, car, indicator, false, 'green')
    }
  })
}

/** Over the crossroads this way. The next place is a roundabout. */
function overLights(side: Side, way: Way) {
  const course = newCourse()
  const { lights, roundabouts } = side === 1 ? ENDS.left : ENDS.right
  const beyond: Record<Way, Spot[]> = {
    ahead: [[36, LANE]],
    left: [
      [-LANE, LANE],
      [-LANE, 36],
    ],
    right: [
      [LANE, LANE],
      [LANE, -36],
    ],
  }
  drive(course, lights, [[-90, LANE], ...beyond[way]])
  expect(course.lights?.took).toBe(way)
  return { course, lights, at: roundabouts[way] }
}

const RIGHT_SIGNAL = { 1: 'left', 2: 'off', 3: 'right', 4: 'right' } as const
const EXITS = [1, 2, 3, 4] as const
const CLEAN = { signalledOff: true, gaveWay: true, clockwise: true, keptLeft: true }

/** Up to the line and over it, slowly enough to have given way. */
function goIn(course: Course, at: Approach, indicator: Indicator, left = LANE) {
  drive(course, at, [wayIn(100, left), wayIn(24, left)], { mph: 18, indicator })
  drive(course, at, [wayIn(24, left), wayIn(15, left)], { mph: 5, indicator })
}

/** As the Highway Code wants it. */
function goClean(course: Course, at: Approach, exit: Exit, laps = 0) {
  goIn(course, at, RIGHT_SIGNAL[exit])
  const last = exit - 0.4 + laps * 4
  drive(course, at, [wayIn(15), ...round(0.4, Math.max(0.5, last - 0.5))], {
    // Nobody indicates left while they pass their exit.
    indicator: laps > 0 ? 'right' : RIGHT_SIGNAL[exit],
  })
  drive(course, at, [...round(Math.max(0.5, last - 0.5), last), road(exit, 21)], {
    indicator: 'left',
  })
  drive(course, at, [road(exit, 21), road(exit, 41)])
}

it('knows the six roundabouts of the world', () => {
  const places = PLACES.filter(({ section }) => section === 'roundabout')
  const known = [ENDS.left, ENDS.right].flatMap(({ roundabouts }) => Object.values(roundabouts))
  expect(known).toHaveLength(6)
  for (const { x, z } of known)
    expect(places.some((place) => place.x === x && place.z === z)).toBe(true)
})

describe.each(SIDES)('in the %s', (_, side) => {
  describe.each(WAYS)('at the roundabout after going %s at the lights', (way) => {
    const setOff = () => overLights(side, way)

    it('has the examiner speak 45 m after the lights', () => {
      const { course, at } = setOff()
      drive(course, at, [wayIn(104), wayIn(95.2)])
      expect(course.stage).toBe('lights')
      drive(course, at, [wayIn(95.2), wayIn(94.8)])
      expect(course.stage).toBe('roundabout')
    })

    it.each(EXITS)('has nothing against exit %d taken well', (exit) => {
      const { course, at } = setOff()
      goClean(course, at, exit)
      expect(course.soFar?.took).toBe(side === 1 ? 'left' : 'right')
      expect(course.lights?.took).toBe(way)
      expect(course.roundabout).toEqual({
        ...CLEAN,
        took: exit,
        indicated: RIGHT_SIGNAL[exit],
      })
    })

    it.each(EXITS)('knows exit %d after going round twice more', (exit) => {
      const { course, at } = setOff()
      goClean(course, at, exit, 2)
      expect(course.roundabout).toMatchObject({ ...CLEAN, took: exit })
    })
  })
})

describe('the notes on the roundabout', () => {
  const setOff = () => overLights(1, 'ahead')
  const roundaboutOf = ({ roundabout }: Course) => roundabout

  it('ends the drive for somebody who goes back the way they came, and for nobody else', () => {
    for (const exit of EXITS) {
      const { course, at } = setOff()
      goClean(course, at, exit)
      const { roundabout } = course
      if (exit === 4)
        expect(course.result).toMatchObject({ topMph: 18, bumps: 0, roundabout, centre: null })
      else expect(course.result).toBeNull()
    }
  })

  it('are complete 40 m past the middle, not before', () => {
    const { course, at } = setOff()
    goIn(course, at, 'off')
    drive(course, at, [wayIn(15), ...round(0.4, 1.6), road(2, 39.8)])
    expect(course.roundabout).toBeNull()
    drive(course, at, [road(2, 39.8), road(2, 40.2)])
    expect(roundaboutOf(course)?.took).toBe(2)
  })

  it('keeps the indicator from the line, not from before or later', () => {
    const { course, at } = setOff()
    drive(course, at, [wayIn(60), wayIn(25)], { indicator: 'left' })
    drive(course, at, [wayIn(25), wayIn(17)], { indicator: 'right' })
    drive(course, at, [wayIn(17), ...round(0.4, 1.6), road(2, 41)])
    expect(roundaboutOf(course)).toMatchObject({ took: 2, indicated: 'right', signalledOff: false })
  })

  it.each([
    [2, 0.4, 0.95, false],
    [2, 1.1, 1.3, true],
    [3, 1.1, 1.9, false],
    [3, 2.1, 2.3, true],
    [4, 2.1, 2.9, false],
    [4, 3.1, 3.3, true],
    // As it comes to the exit before its own, a car may begin.
    [2, 0.9, 1.6, true],
    [3, 1.9, 2.6, true],
    [4, 2.9, 3.6, true],
    // Earlier, others think it leaves by that one. That it goes on indicating does not help them.
    [2, 0.4, 1.6, false],
    [2, 0.8, 1.6, false],
    [3, 1.1, 2.6, false],
    [3, 1.8, 2.6, false],
    [4, 2.1, 3.6, false],
  ] as const)(
    'for exit %d, takes a left indicator from %f to %f quarters round as signalling off: %s',
    (exit, from, to, signalledOff) => {
      const { course, at } = setOff()
      goIn(course, at, RIGHT_SIGNAL[exit])
      if (from > 0.4) drive(course, at, [wayIn(15), ...round(0.4, from)])
      drive(course, at, round(from, to), { indicator: 'left' })
      drive(course, at, [...round(to, exit - 0.4), road(exit, 21), road(exit, 41)])
      expect(roundaboutOf(course)).toMatchObject({ took: exit, signalledOff })
    },
  )

  it('takes the left indicator from the way in as signalling off only for the first exit', () => {
    for (const [exit, signalledOff] of [
      [1, true],
      [2, false],
      [3, false],
    ] as const) {
      const { course, at } = setOff()
      goIn(course, at, 'left')
      drive(course, at, [wayIn(15), ...round(0.4, exit - 0.4), road(exit, 21)], {
        indicator: 'left',
      })
      drive(course, at, [road(exit, 21), road(exit, 41)])
      expect(roundaboutOf(course)).toMatchObject({ indicated: 'left', signalledOff })
    }
  })

  it('wants it on for the first exit until the car leaves the circle', () => {
    const offAfter = (spots: readonly Spot[], rest: readonly Spot[]) => {
      const { course, at } = setOff()
      drive(course, at, [wayIn(60), wayIn(19)], { indicator: 'left' })
      drive(course, at, spots, { indicator: 'left' })
      drive(course, at, [spots.at(-1) as Spot, ...rest, road(1, 41)])
      return roundaboutOf(course)
    }
    const path = [wayIn(15), ...round(0.4, 0.6)]
    expect(offAfter([wayIn(19), wayIn(17)], path)).toMatchObject({
      took: 1,
      indicated: 'left',
      signalledOff: false,
    })
    expect(offAfter([wayIn(19), wayIn(15), ...round(0.4, 0.5)], [])?.signalledOff).toBe(false)
    expect(offAfter([wayIn(19), ...path, road(1, 15.5)], [])?.signalledOff).toBe(true)
    // Switched on again in time.
    const { course, at } = setOff()
    goIn(course, at, 'left')
    drive(course, at, [wayIn(15), ...round(0.4, 0.5)])
    drive(course, at, [...round(0.5, 0.6), road(1, 21)], { indicator: 'left' })
    drive(course, at, [road(1, 21), road(1, 41)])
    expect(roundaboutOf(course)?.signalledOff).toBe(true)
  })

  it('does not count an indicator that comes on after the circle', () => {
    const { course, at } = setOff()
    goIn(course, at, 'off')
    drive(course, at, [wayIn(15), ...round(0.4, 1.6), road(2, 21)])
    drive(course, at, [road(2, 21), road(2, 41)], { indicator: 'left' })
    expect(roundaboutOf(course)?.signalledOff).toBe(false)
  })

  it.each([
    [5, true],
    [7, false],
  ])('looks at the speed at the line: %d mph', (mph, gaveWay) => {
    const { course, at } = setOff()
    drive(course, at, [wayIn(60), wayIn(24)], { mph: 18 })
    drive(course, at, [wayIn(24), wayIn(16)], { mph })
    // Slowing down on the circle is too late.
    drive(course, at, [wayIn(16), ...round(0.4, 0.6)], { mph: 12 })
    drive(course, at, [...round(0.6, 1.6), road(2, 41)], { mph: 3 })
    expect(roundaboutOf(course)?.gaveWay).toBe(gaveWay)
  })

  it.each([
    [8, true],
    [12, false],
  ])('counts slowing down %d m before the line: %s', (metres, gaveWay) => {
    const { course, at } = setOff()
    // The front of the car is 2 m ahead of its middle.
    const middle = ROUNDABOUT.giveWayRadius + FRONT + metres
    drive(course, at, [wayIn(60), wayIn(middle + 0.5)], { mph: 18 })
    drive(course, at, [wayIn(middle + 0.5), wayIn(middle)], { mph: 2 })
    drive(course, at, [wayIn(middle), wayIn(16), ...round(0.4, 1.6), road(2, 41)], { mph: 12 })
    expect(roundaboutOf(course)?.gaveWay).toBe(gaveWay)
  })

  it('notices the short cut to the right, with the island on the left', () => {
    const { course, at } = setOff()
    goIn(course, at, 'right')
    drive(course, at, [wayIn(15), ...round(-0.3, -0.7, 14), road(3, 21), road(3, 41)])
    expect(roundaboutOf(course)).toMatchObject({ took: 3, clockwise: false })
  })

  it.each([
    [1, -2.6],
    [2, -1.6],
    [4, -3.6],
  ] as const)('notices exit %d reached the wrong way round', (exit, to) => {
    const { course, at } = setOff()
    goIn(course, at, 'off')
    drive(course, at, [wayIn(15), ...round(-0.4, to), road(exit, 21), road(exit, 41)])
    expect(roundaboutOf(course)).toMatchObject({ took: exit, clockwise: false })
  })

  it('forgives a short way back on the circle, but not a long one', () => {
    for (const [back, clockwise] of [
      [0.3, true],
      [0.6, false],
    ] as const) {
      const { course, at } = setOff()
      goIn(course, at, 'off')
      drive(course, at, [wayIn(15), ...round(0.4, 1.8)])
      drive(course, at, round(1.8, 1.8 - back), { backwards: true })
      drive(course, at, [...round(1.8 - back, 1.8), road(2, 41)])
      expect(roundaboutOf(course)).toMatchObject({ took: 2, clockwise })
    }
  })

  it('notices the wrong side of the road, for more than a moment', () => {
    const wrong = (before: number, after: number, atLine = LANE) => {
      const { course, at } = setOff()
      drive(course, at, [wayIn(80, -LANE), wayIn(80 - before, -LANE)])
      drive(course, at, [wayIn(80 - before), wayIn(24)])
      goInFrom24(course, at, atLine)
      drive(course, at, [road(2, 23, -LANE), road(2, 23 + after, -LANE)])
      drive(course, at, [road(2, 23 + after), road(2, 41)])
      return roundaboutOf(course)?.keptLeft
    }
    const goInFrom24 = (course: Course, at: Approach, left: number) =>
      drive(course, at, [wayIn(24, left), wayIn(15, left), ...round(0.4, 1.6), road(2, 21)])
    expect(wrong(0, 0)).toBe(true)
    expect(wrong(4, 4)).toBe(true)
    expect(wrong(14, 0)).toBe(false)
    expect(wrong(0, 14)).toBe(false)
    expect(wrong(0, 0, -LANE)).toBe(false)
  })

  it('looks at the side of the road at the end too', () => {
    const { course, at } = setOff()
    goIn(course, at, 'off')
    drive(course, at, [wayIn(15), ...round(0.4, 1.6), road(2, 35), road(2, 41, -LANE)])
    expect(roundaboutOf(course)?.keptLeft).toBe(false)
  })
})

describe('somebody who goes back', () => {
  const setOff = () => overLights(-1, 'left')

  it('reverses out after coming in too fast, and gets a new chance', () => {
    const { course, at } = setOff()
    drive(course, at, [wayIn(60), wayIn(17), ...round(0.1, 0.4)], { mph: 18, indicator: 'left' })
    drive(course, at, [...round(0.4, 0.1), wayIn(17), wayIn(60)], { backwards: true, mph: 4 })
    expect(course.roundabout).toBeNull()
    goClean(course, at, 3)
    expect(course.roundabout).toEqual({ ...CLEAN, took: 3, indicated: 'right' })
  })

  it('does not lose what happened by reversing a few metres', () => {
    const { course, at } = setOff()
    drive(course, at, [wayIn(60), wayIn(14)], { mph: 18 })
    drive(course, at, [wayIn(14), wayIn(25)], { backwards: true, mph: 4 })
    drive(course, at, [wayIn(25), wayIn(14)], { mph: 4, indicator: 'left' })
    drive(course, at, [wayIn(14), ...round(0.4, 0.6), road(1, 41)], { indicator: 'left' })
    expect(course.roundabout).toMatchObject({ gaveWay: false, indicated: 'left' })
  })

  it('turns round before the roundabout, or in its mouth, and comes back', () => {
    for (const nearest of [50, 18, 14]) {
      const { course, at } = setOff()
      drive(course, at, [wayIn(100), wayIn(nearest), wayIn(nearest, -LANE), wayIn(60, -LANE)])
      expect(course.roundabout).toBeNull()
      drive(course, at, [wayIn(60, -LANE), wayIn(100, -LANE)])
      expect(course.roundabout).toBeNull()
      goClean(course, at, 2)
      expect(course.roundabout).toEqual({ ...CLEAN, took: 2, indicated: 'off' })
    }
  })

  it('goes in the wrong way, turns round and leaves by the way in, and comes back', () => {
    const { course, at } = setOff()
    goIn(course, at, 'off')
    drive(course, at, [wayIn(15), ...round(-0.2, -0.9)])
    drive(course, at, [...round(-0.9, -0.2), wayIn(20, -LANE), wayIn(60, -LANE)])
    expect(course.roundabout).toBeNull()
    goClean(course, at, 2)
    expect(course.roundabout).toEqual({ ...CLEAN, took: 2, indicated: 'off' })
  })

  it('goes back over the crossroads to another roundabout, or to the street', () => {
    const { course, lights, at } = setOff()
    drive(course, at, [wayIn(100), wayIn(60), wayIn(60, -LANE), wayIn(104, -LANE)])
    const before = course.lights
    // The first road, and up the street past where the drive began.
    drive(course, lights, [
      [LANE, 36],
      [0, -LANE],
      [-178, -LANE],
      [-178, -189],
      [-178, 0],
      [0, LANE],
      [36, LANE],
    ])
    expect(course.roundabout).toBeNull()
    expect(course.stage).toBe('roundabout')
    expect(course.lights).toBe(before)
    goClean(course, ENDS.right.roundabouts.ahead, 1)
    expect(course.roundabout).toEqual({ ...CLEAN, took: 1, indicated: 'left' })
  })

  it('turns round on the way out, and takes the next exit', () => {
    const { course, at } = setOff()
    goIn(course, at, 'right')
    drive(course, at, [wayIn(15), ...round(0.4, 0.6), road(1, 38), road(1, 38, -LANE)])
    drive(course, at, [road(1, 38, -LANE), road(1, 17, -LANE), ...round(1.4, 1.6)])
    expect(course.roundabout).toBeNull()
    drive(course, at, [...round(1.6, 1.7), road(2, 21), road(2, 41)], { indicator: 'left' })
    expect(course.roundabout).toEqual({ ...CLEAN, took: 2, indicated: 'right' })
  })
})
