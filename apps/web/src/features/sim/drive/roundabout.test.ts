import { describe, expect, it } from 'vitest'
import { ROUNDABOUT } from '../places'
import type { Exit, Stage } from '../store'
import { put, toCircle } from './approach'
import { FRONT, MPH } from './physics'
import { FRAME, goRound, KEYS, LANE, none, placeAt, SIDES, toRoundabout, WAYS } from './testDriver'
import { advance, newTrip, type Orders, type Trip } from './trip'

const EXITS = [1, 2, 3, 4] as const
const INDICATED = { 1: 'left', 2: 'off', 3: 'right', 4: 'right' } as const

/** Metres from the middle, along the road the car is on. */
const outOf = (trip: Trip) => {
  const { ahead, left } = placeAt(trip)
  return Math.max(Math.abs(ahead), Math.abs(left))
}

describe.each(SIDES)('a roundabout in the %s, with arrow keys', (_, side) => {
  describe.each(WAYS)('after going %s at the lights', (way) => {
    it.each(EXITS.flatMap((exit) => [10, 11, 12].map((mph) => [exit, mph] as const)))(
      'lets a learner take exit %d at %d mph',
      (exit, mph) => {
        const trip = toRoundabout(side, way)
        goRound(trip, exit, { mph, slowsTo: 4.5 })
        expect(trip.car.bumps).toBe(0)
        expect(trip.course.soFar?.took).toBe(side === 1 ? 'left' : 'right')
        expect(trip.course.lights?.took).toBe(way)
        expect(trip.course.roundabout).toEqual({
          took: exit,
          indicated: INDICATED[exit],
          signalledOff: true,
          gaveWay: true,
          clockwise: true,
          keptLeft: true,
        })
        expect(trip.stalk.on).toBe('off')
      },
    )
  })
})

describe('what a learner on arrow keys does wrong at the roundabout', () => {
  it('notices that nobody was told', () => {
    const trip = toRoundabout(1, 'left')
    goRound(trip, 3, { mph: 11, slowsTo: 4.5, indicators: { before: 'off', leaving: 'off' } })
    expect(trip.course.roundabout).toMatchObject({ indicated: 'off', signalledOff: false })
  })

  it('notices who does not slow down at the line', () => {
    const trip = toRoundabout(-1, 'ahead')
    goRound(trip, 2, { mph: 12 })
    expect(trip.course.roundabout).toMatchObject({ took: 2, gaveWay: false })
  })

  it.each([
    [1, ['left before', 'off after']],
    [3, ['right before', 'left on it', 'off after']],
  ] as const)('leaves the indicator alone on the circle, for exit %d', (exit, changes) => {
    const trip = toRoundabout(1, 'right')
    const { circle } = trip.course
    const seen: string[] = []
    let { on } = trip.stalk
    Object.defineProperty(trip.stalk, 'on', {
      get: () => on,
      set: (to) => {
        on = to
        seen.push(`${to} ${circle.circling ? 'on it' : circle.crossed ? 'after' : 'before'}`)
      },
    })
    goRound(trip, exit, { mph: 11, slowsTo: 4.5 })
    expect(seen).toEqual(changes)
  })

  it('does not steer for a learner on the circle, where the road has no direction', () => {
    const trip = toRoundabout(1, 'ahead')
    const { car } = trip
    const { at } = placeAt(trip)
    // A quarter of the way round, almost in line with the road the car came from.
    put(car, at, 0, 13)
    advance(trip, FRAME, none(), KEYS)
    car.heading = Math.PI / 2 + 0.15
    car.steer = 0
    for (let t = 0; t < 0.5; t += FRAME) advance(trip, FRAME, none(), KEYS)
    expect(car.heading).toBeCloseTo(Math.PI / 2 + 0.15, 5)
  })

  it('can reverse out of the circle and come again', () => {
    const trip = toRoundabout(1, 'ahead')
    const { car } = trip
    while (toCircle(placeAt(trip).at, car) > -4)
      advance(trip, FRAME, { ...none(), go: car.speed < 12 * MPH ? 1 : 0 }, KEYS)
    for (let t = 0; t < 60 && toCircle(placeAt(trip).at, car) < 25; t += FRAME)
      advance(trip, FRAME, { ...none(), brake: 1 }, KEYS)
    while (car.speed < 0) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.course.result).toBeNull()
    goRound(trip, 1, { mph: 10, slowsTo: 4.5 })
    expect(trip.course.roundabout).toMatchObject({
      took: 1,
      gaveWay: true,
      clockwise: true,
    })
  })

  it('stops by itself on the way back to the crossroads, even from 30 mph', () => {
    const trip = toRoundabout(-1, 'right')
    goRound(trip, 4, { mph: 11 })
    const { car } = trip
    expect(outOf(trip)).toBeLessThan(40.5)
    car.speed = 30 * MPH
    for (let t = 0; t < 10; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(car.speed).toBe(0)
    expect(car.bumps).toBe(0)
    expect(outOf(trip) + FRONT).toBeLessThan(ROUNDABOUT.reach)
  })

  it('stops a car that rolls back after the finish', () => {
    const trip = toRoundabout(1, 'left')
    goRound(trip, 4, { mph: 11 })
    trip.car.speed = -2
    for (let t = 0; t < 8; t += FRAME) advance(trip, FRAME, { ...none(), brake: 1 }, KEYS)
    expect(trip.car.speed).toBe(0)
    expect(outOf(trip)).toBeGreaterThan(35)
  })
})

describe.each(['left', 'right'] as const)(
  'a roundabout with assisted driving, after a %s turn',
  (turn) => {
    const ride = (trip: Trip, seconds: number, orders: Partial<Orders>) => {
      const all = { ...KEYS, assisted: true, picked: turn, ...orders }
      for (let t = 0; t < seconds; t += FRAME) advance(trip, FRAME, none(), all)
    }
    const rideTo = (stage: Stage, trip: Trip, orders: Partial<Orders>) => {
      while (trip.course.stage !== stage) ride(trip, FRAME, orders)
    }

    it.each(WAYS)('has no trouble with an exit after pulling up and going %s', (way) => {
      const trip = newTrip()
      rideTo('next', trip, {})
      rideTo('lights', trip, { pickedNext: 'pull-up' })
      ride(trip, 100, { pickedNext: 'pull-up', pickedLights: way, pickedExit: 3 })
      expect(trip.car.bumps).toBe(0)
      expect(trip.course.soFar?.stop?.side).toBe('left')
      expect(trip.course.roundabout).toMatchObject({ took: 3, signalledOff: true })
      expect(trip.stalk.on).toBe('off')
    })

    describe.each(WAYS)('and %s at the lights', (way) => {
      const before = { pickedNext: 'continue', pickedLights: way } as const

      it('waits at the line until the learner has chosen, then tells others first', () => {
        const trip = newTrip()
        rideTo('roundabout', trip, before)
        ride(trip, 40, before)
        const { at } = placeAt(trip)
        expect(trip.car.speed).toBe(0)
        expect(toCircle(at, trip.car)).toBeGreaterThan(0)
        expect(toCircle(at, trip.car)).toBeLessThan(1)
        expect(trip.stalk.on).toBe('off')
        ride(trip, 1, { ...before, pickedExit: 3 })
        expect(trip.stalk.on).toBe('right')
        expect(trip.car.speed).toBe(0)
        ride(trip, 60, { ...before, pickedExit: 3 })
        expect(trip.course.roundabout).toMatchObject({ took: 3, gaveWay: true })
        expect(trip.car.bumps).toBe(0)
      })

      it.each(EXITS)('takes exit %d without a mistake', (exit: Exit) => {
        const trip = newTrip()
        const { car, course, stalk } = trip
        rideTo('roundabout', trip, before)
        let sharpestTurn = 0
        const shown: string[] = []
        for (let t = 0; t < 70; t += FRAME) {
          const { heading } = car
          ride(trip, FRAME, { ...before, pickedExit: exit })
          sharpestTurn = Math.max(
            sharpestTurn,
            (Math.abs(car.heading - heading) / FRAME) * car.speed,
          )
          expect(car.onKerb).not.toContain(true)
          if (stalk.on !== shown.at(-1)) shown.push(stalk.on)
        }
        // No more than a car full of people would like.
        expect(sharpestTurn).toBeLessThan(2)
        expect(shown).toEqual(exit < 3 ? ['off', 'left', 'off'] : ['off', 'right', 'left', 'off'])
        expect(course).toMatchObject({ soFar: { took: turn }, lights: { took: way } })
        expect(course.topSpeed / MPH).toBeLessThanOrEqual(ROUNDABOUT.limitMph)
        // Straight back it stops by itself; on the other roads it waits before the test centre.
        expect(course.result === null).toBe(exit !== 4)
        expect(course.roundabout).toEqual({
          took: exit,
          indicated: INDICATED[exit],
          signalledOff: true,
          gaveWay: true,
          clockwise: true,
          keptLeft: true,
        })
        expect(car.speed).toBe(0)
        const { ahead, left } = placeAt(trip)
        expect(Math.min(Math.abs(ahead), Math.abs(left))).toBeCloseTo(LANE, 0)
      })
    })
  },
)
