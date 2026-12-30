import { afterEach, describe, expect, it } from 'vitest'
import { inParkedCar, type Turn } from '../layout'
import { CENTRE, PLACES, placesFrom, ROUNDABOUT, surfaceAt } from '../places'
import {
  APART,
  type Approach,
  aheadOf,
  type Circus,
  ENDS,
  headingAhead,
  headingLeft,
  leftOf,
  put,
} from './approach'
import { freeBay } from './parking'
import { FRONT, HALF_WIDTH, type Input, MPH, REAR, touches } from './physics'
import {
  BAYS,
  copyOf,
  FRAME,
  goRound,
  KEYS,
  LANE,
  none,
  parkIn,
  placeInCarPark,
  SIDES,
  type Side,
  toCentre,
  toRoundabout,
  WAYS,
} from './testDriver'
import { advance, newTrip, type Orders, roundOf, type Trip } from './trip'

const TURNS = ['left', 'right'] as const
const ONWARDS = [1, 2, 3] as const
const ROUTES = SIDES.flatMap(([name, side]) =>
  WAYS.flatMap((way) => ONWARDS.map((exit) => ({ name, side, way, exit }))),
)
const { halfWidth, bays } = CENTRE
const endOf = (side: Side) => ENDS[side === 1 ? 'left' : 'right']
const CLEAN = { forwards: true, inLines: true }

const hold = (trip: Trip, seconds: number, keys: Partial<Input> = {}) => {
  for (let t = 0; t < seconds; t += FRAME) advance(trip, FRAME, { ...none(), ...keys }, KEYS)
}

/** Holds these keys down until something is so. */
const holdUntil = (trip: Trip, keys: Partial<Input>, done: () => boolean) => {
  for (let t = 0; !done(); t += FRAME) {
    if (t > 60) throw new Error('waited in vain')
    hold(trip, FRAME, keys)
  }
}

/** Lets go of the keys that move the car, and stops with the other pedal. */
const stop = (trip: Trip) => {
  const { car } = trip
  // Held a moment too long, either pedal makes it drive off the other way.
  for (let t = 0; car.speed !== 0; t += FRAME) {
    if (t > 60) throw new Error('waited in vain')
    hold(trip, FRAME, car.speed > 0 ? { brake: 1 } : { go: 1 })
  }
}

/** Puts the car somewhere in the car park. `turned`: from the way in, to the left. */
function putCar(trip: Trip, ahead: number, left: number, turned = 0) {
  const { at } = placeInCarPark(trip)
  put(trip.car, at, ahead, left)
  Object.assign(trip.car, {
    heading: Math.atan2(at.aheadX, at.aheadZ) + turned,
    speed: 0,
    steer: 0,
    reversing: false,
    bumps: 0,
    onKerb: [false, false, false, false],
  })
}

/** A car at the start of the road to a test centre. */
const onTheRoad = toCentre(1, 'ahead', 2)
const setOff = () => copyOf(onTheRoad)
const LEFT = Math.PI / 2

/** A parked car in every bay nearest a gate. */
const FULL = [20.5, -20.5].flatMap((out) =>
  [6.25, -6.25].flatMap((beside) => [
    { x: out, z: beside, heading: 0 },
    { x: beside, z: out, heading: 90 },
  ]),
)

const { parkedCars } = CENTRE as { parkedCars: { x: number; z: number; heading: number }[] }
const real = [...parkedCars]
/** Other cars than the model really has, until the end of the test. */
const fill = (cars: readonly (typeof real)[number][]) => {
  const all = [...cars]
  parkedCars.splice(0, parkedCars.length, ...all)
}
afterEach(() => fill(real))

/** Everything a learner can hold down for a moment. */
const PRESSES = [{ go: 1 }, { brake: 1 }].flatMap((pedal) =>
  [0, 1, -1].map((steer) => ({ ...pedal, steer })),
)
/**
 * Whether short presses, one after the other, bring the car from where it stands to the middle of a
 * lane, well away from there. Tries all of them in turn, and never the same place twice.
 */
function findsAWayOut(trip: Trip): boolean {
  const { car } = trip
  const { ahead: fromAhead, left: fromLeft } = placeInCarPark(trip)
  const seen = new Set<string>()
  const waiting = [structuredClone(car)]
  for (let from = waiting.shift(); from && seen.size < 3000; from = waiting.shift())
    for (const keys of PRESSES) {
      Object.assign(car, structuredClone(from))
      // The brake is held for a moment before the car goes backwards.
      hold(trip, keys.brake ? 3 : 1.4, keys)
      stop(trip)
      const { ahead, left } = placeInCarPark(trip)
      const inLane = Math.min(Math.abs(ahead), Math.abs(left)) < halfWidth - HALF_WIDTH
      if (inLane && Math.hypot(ahead - fromAhead, left - fromLeft) > 4) return true
      const place = [ahead * 4, left * 4, car.heading * 8].map(Math.round).join()
      if (seen.has(place)) continue
      seen.add(place)
      waiting.push(structuredClone(car))
    }
  return false
}

/** How far the outline goes beyond the sides of a bay, while it is between the lane and the back. */
function overLines({ car }: Trip, at: Approach, middle: number) {
  let over = -9
  for (const beside of [HALF_WIDTH, -HALF_WIDTH])
    for (let along = REAR; along <= FRONT; along += 0.2) {
      const x = car.x + along * Math.sin(car.heading) + beside * Math.cos(car.heading)
      const z = car.z + along * Math.cos(car.heading) - beside * Math.sin(car.heading)
      if (Math.abs(leftOf(at, x, z)) > halfWidth)
        over = Math.max(over, Math.abs(aheadOf(at, x, z) - middle) - bays.width / 2)
    }
  return over
}

it('knows the test centres of the world, and which end each belongs to', () => {
  for (const [side, end] of Object.entries(ENDS))
    for (const { place, centres } of Object.values(end.roundabouts)) {
      expect(PLACES).toContain(place)
      const known = placesFrom(place).filter(({ section }) => section === 'centre')
      for (const { x, z } of Object.values(centres)) {
        expect(known.some((centre) => centre.x === x && centre.z === z)).toBe(true)
        expect((side === 'left' ? 1 : -1) * x).toBeGreaterThan(CENTRE.gate)
      }
    }
})

describe.each(ROUTES)(
  'the test centre in the $name, $way at the lights and exit $exit',
  (route) => {
    const { side, way, exit } = route

    it('lets a learner park with arrow keys, on both sides', { timeout: 20_000 }, () => {
      const onTheRoad = toCentre(side, way, exit)
      for (const turn of TURNS)
        for (const mph of [3, 4])
          for (const bay of BAYS) {
            const trip = copyOf(onTheRoad)
            expect(trip.course.stage).toBe('centre')
            parkIn(trip, turn, { mph, bay })
            expect(trip.course.result).toMatchObject({
              took: side === 1 ? 'left' : 'right',
              bumps: 0,
              lights: { took: way },
              roundabout: { took: exit },
              centre: { ...CLEAN, side: turn },
            })
            expect(Math.abs(placeInCarPark(trip).ahead - bay)).toBeLessThan(bays.width / 2)
          }
    })

    it.each(TURNS)('drives an assisted car into a bay on the %s', (bay) => {
      const trip = newTrip()
      const { car, course, stalk, pilot } = trip
      const orders: Orders = {
        ...KEYS,
        assisted: true,
        picked: side === 1 ? 'left' : 'right',
        pickedNext: 'continue',
        pickedLights: way,
        pickedExit: exit,
      }
      const ride = (seconds: number) => {
        for (let t = 0; t < seconds; t += FRAME) advance(trip, FRAME, none(), orders)
      }
      while (course.stage !== 'centre') ride(FRAME)
      ride(40)
      // Waits before the gate, for as long as it takes.
      const { at, ahead, left } = placeInCarPark(trip)
      expect(car.speed).toBe(0)
      expect(course.result).toBeNull()
      expect(ahead + FRONT).toBeLessThan(-CENTRE.gate)
      expect(ahead + FRONT).toBeGreaterThan(-CENTRE.gate - 6)
      expect(left).toBeCloseTo(LANE, 1)
      expect(stalk.on).toBe('off')

      orders.pickedBay = bay
      ride(1)
      expect(stalk.on).toBe(bay)
      expect(car.speed).toBe(0)
      let sharpestTurn = 0
      let over = -9
      for (let t = 0; t < 40 && !course.result; t += FRAME) {
        const { heading } = car
        ride(FRAME)
        sharpestTurn = Math.max(sharpestTurn, (Math.abs(car.heading - heading) / FRAME) * car.speed)
        over = Math.max(over, overLines(trip, at, pilot.bay?.ahead ?? 0))
      }
      expect(course.result).toMatchObject({ bumps: 0, centre: { ...CLEAN, side: bay } })
      expect(sharpestTurn).toBeLessThan(2)
      expect(over).toBeLessThan(0)
      expect(stalk.on).toBe('off')
      const parked = placeInCarPark(trip)
      expect(parked.ahead).toBeCloseTo(pilot.bay?.ahead ?? 0, 1)
      expect(Math.abs(headingLeft(at, car.heading))).toBeCloseTo(1, 3)
      expect(Math.abs(parked.left)).toBeCloseTo(halfWidth + bays.length / 2, 1)
    })

    it('stands on the same ground when the world grows, and when it shrinks again', () => {
      const at = endOf(side).roundabouts[way]
      const spot = { x: 0, z: 0 }
      // It happens 35 m past the crossroads, and no part of the car is as far from there as this.
      for (let past = 30; past <= 40; past += 0.25)
        for (let left = -7; left <= 7; left += 0.25) {
          put(spot, at, past - APART, left)
          expect(surfaceAt(spot.x, spot.z, at.place)).toBe(surfaceAt(spot.x, spot.z, null))
        }
    })
  },
)

/** Somebody who has chosen everything before the examiner asks. */
const orders: Orders = {
  ...KEYS,
  assisted: true,
  picked: 'left',
  pickedNext: 'pull-up',
  pickedLights: 'right',
  pickedExit: 3,
  pickedBay: 'left',
}

describe('an assisted car at the test centre', () => {
  it('does not stop at the gate for somebody who has chosen, also after pulling up', () => {
    // On the last road here the car is as far from the first junction as where it pulled up.
    const trip = newTrip()
    const { car, course, stalk } = trip
    const shown: string[] = []
    // Chooses late, so the car pulls up as far along as it ever does.
    while (Math.abs(car.x) < 60) advance(trip, FRAME, none(), { ...orders, pickedNext: null })
    while (course.stage !== 'centre') advance(trip, FRAME, none(), orders)
    for (let t = 0; t < 60 && !course.result; t += FRAME) {
      advance(trip, FRAME, none(), orders)
      if (placeInCarPark(trip).ahead < -20) expect(car.speed).toBeGreaterThan(1)
      if (stalk.on !== shown.at(-1)) shown.push(stalk.on)
    }
    expect(shown).toEqual(['off', 'left', 'off'])
    expect(course.result).toMatchObject({ stop: { side: 'left' }, centre: CLEAN })
  })

  it('has a free bay to go to on every way in', () => {
    for (const { side, way } of ROUTES)
      for (const at of Object.values(endOf(side).roundabouts[way].centres))
        for (const turn of TURNS) {
          const spot = { x: 0, z: 0 }
          put(spot, at, freeBay(at, turn).ahead, turn === 'left' ? 6.25 : -6.25)
          const heading = Math.atan2(at.aheadX, at.aheadZ) + (turn === 'left' ? LEFT : -LEFT)
          const { place } = endOf(side).roundabouts[way]
          expect(touches(spot.x, spot.z, heading, place)).toBe(false)
        }
  })
})

describe('parked cars', () => {
  it('are never in the bay the self-driving car takes', () => {
    const at = ENDS.left.roundabouts.left.centres.right
    const spot = { x: 0, z: 0 }
    for (const side of TURNS) {
      fill([])
      const first = freeBay(at, side)
      put(spot, at, first.ahead, side === 'left' ? 6.25 : -6.25)
      fill([{ x: spot.x - at.x, z: spot.z - at.z, heading: 0 }])
      expect(freeBay(at, side).ahead).not.toBeCloseTo(first.ahead)
      expect(freeBay(at, side === 'left' ? 'right' : 'left').ahead).toBe(first.ahead)
    }
  })

  it('leave room to park, also right beside one', () => {
    fill(FULL)
    for (const side of TURNS) {
      const byHand = setOff()
      parkIn(byHand, side, { mph: 4, bay: BAYS[0] })
      expect(byHand.course.result).toMatchObject({ bumps: 0, centre: { ...CLEAN, side } })

      const assisted = newTrip()
      for (let t = 0; t < 250 && !assisted.course.result; t += FRAME)
        advance(assisted, FRAME, none(), { ...orders, pickedBay: side })
      expect(assisted.course.result).toMatchObject({ bumps: 0, centre: { ...CLEAN, side } })
    }
  })
})

describe('what counts as parking', () => {
  const parked = (ahead: number, left: number, turned: number) => {
    const trip = setOff()
    putCar(trip, ahead, left, turned)
    hold(trip, 8)
    return trip.course.result?.centre
  }
  /** The middle of a row, out from the middle of the car park. */
  const DEEP = halfWidth + bays.length / 2

  /** Straight on at walking speed, until the car stands in the middle of the bay on the left. */
  const goIn = (trip: Trip) => {
    while (placeInCarPark(trip).left < DEEP - 0.3)
      hold(trip, FRAME, { go: trip.car.speed < 1.5 ? 1 : 0 })
    stop(trip)
  }

  it('knows the side for every bay, as seen on the way in', () => {
    for (let bay = 0; bay < bays.count; bay++) {
      const along = bays.from + (bay + 0.5) * bays.width
      for (const a of [1, -1])
        for (const l of [1, -1]) {
          const side: Turn = l === 1 ? 'left' : 'right'
          expect(parked(a * along, l * DEEP, l * LEFT)).toMatchObject({ side, inLines: true })
          expect(parked(a * DEEP, l * along, 0)).toMatchObject({ side, inLines: true })
        }
    }
  })

  it.each([
    ['in the middle', 0, 0, 0, true],
    ['near a line', 0.6, 0, 0, true],
    ['near the other line', -0.6, 0, 0, true],
    ['over a line', 0.7, 0, 0, false],
    ['over the other line', -0.7, 0, 0, false],
    ['a little crooked', 0, 0, 0.2, true],
    ['too crooked', 0, 0, 0.5, false],
    ['near the back', 0, 0.55, 0, true],
    ['over the back', 0, 0.65, 0, false],
    ['near the lane', 0, -0.55, 0, true],
    ['out in the lane', 0, -0.7, 0, false],
  ] as const)('looks at the whole outline: %s', (_, along, deep, crooked, inLines) => {
    expect(parked(-14.5 + along, DEEP + deep, LEFT + crooked)?.inLines).toBe(inLines)
    expect(parked(14.5 + along, -DEEP - deep, -LEFT + crooked)?.inLines).toBe(inLines)
    expect(parked(DEEP + deep, 17.5 + along, crooked)?.inLines).toBe(inLines)
    expect(parked(-DEEP - deep, -17.5 + along, crooked)?.inLines).toBe(inLines)
  })

  it.each([
    ['before the gate', -30, LANE],
    ['at the gate', -23.5, LANE],
    ['in the lane beside the bays', -16, LANE],
    ['half in a bay', -16, 3.4],
    ['in the open square', 0, 0],
    ['in the lane across', LANE, 16],
    ['on the road, where a bay is in the car park', -14.5 - 60, LANE],
  ] as const)('never takes waiting for parking: %s', (_, ahead, left) => {
    const trip = setOff()
    putCar(trip, ahead, left)
    hold(trip, 30)
    expect(trip.course.result).toBeNull()
    expect(trip.car.speed).toBe(0)
  })

  it('waits 2.5 seconds, with no foot on the accelerator', () => {
    const trip = setOff()
    putCar(trip, -14.5, DEEP, LEFT)
    // Pushes against the fence behind the bay: that is not parking.
    hold(trip, 6, { go: 1 })
    expect(trip.course.result).toBeNull()
    // Straight out again, until it is between the lines.
    holdUntil(trip, { brake: 1 }, () => placeInCarPark(trip).left < DEEP + 0.4)
    stop(trip)
    hold(trip, 2.4)
    expect(trip.course.result).toBeNull()
    hold(trip, 0.4)
    expect(trip.course.result?.centre).toEqual({ side: 'left', forwards: true, inLines: true })
  })

  it('gives somebody who is not between the lines 7 seconds, and the time again if they move', () => {
    const trip = setOff()
    putCar(trip, -14.5, DEEP, LEFT + 0.5)
    hold(trip, 6.8)
    expect(trip.course.result).toBeNull()
    hold(trip, 0.8, { go: 0.2 })
    stop(trip)
    hold(trip, 6.8)
    expect(trip.course.result).toBeNull()
    hold(trip, 0.4)
    expect(trip.course.result?.centre?.inLines).toBe(false)
  })

  it('lets somebody who stopped crooked think, and straighten up', () => {
    const trip = setOff()
    putCar(trip, -14.5, DEEP, LEFT + 0.5)
    hold(trip, 5)
    holdUntil(trip, { brake: 1 }, () => placeInCarPark(trip).left <= -LANE)
    stop(trip)
    putCar(trip, -14.5, 0, LEFT)
    goIn(trip)
    hold(trip, 3)
    expect(trip.course.result?.centre).toEqual({ side: 'left', forwards: true, inLines: true })
  })

  /** From the lane into a bay in a straight line, across it. */
  const across = (way: 'forwards' | 'backwards') => {
    const trip = setOff()
    putCar(trip, -14.5, 0, way === 'forwards' ? LEFT : -LEFT)
    if (way === 'forwards') goIn(trip)
    else {
      holdUntil(trip, { brake: 1 }, () => placeInCarPark(trip).left >= DEEP - 0.3)
      stop(trip)
    }
    return trip
  }

  it('knows who reversed in', () => {
    const trip = across('backwards')
    hold(trip, 3)
    expect(trip.course.result?.centre).toEqual({ side: 'left', forwards: false, inLines: true })
  })

  it('does not mind straightening up in the bay', () => {
    const forwards = across('forwards')
    hold(forwards, 1.2, { brake: 1 })
    stop(forwards)
    expect(placeInCarPark(forwards).left).toBeGreaterThan(halfWidth)
    hold(forwards, 3)
    expect(forwards.course.result?.centre?.forwards).toBe(true)

    const backwards = across('backwards')
    hold(backwards, 0.4, { go: 1 })
    stop(backwards)
    hold(backwards, 3)
    expect(backwards.course.result?.centre?.forwards).toBe(false)
  })

  it('looks at the last way in', () => {
    const trip = across('backwards')
    // Out again, round, and in forwards.
    putCar(trip, -14.5, 0, LEFT)
    hold(trip, FRAME)
    goIn(trip)
    hold(trip, 3)
    expect(trip.course.result?.centre?.forwards).toBe(true)
  })

  it('leaves the car where it is, whatever the learner presses', () => {
    const trip = setOff()
    parkIn(trip, 'left', { mph: 4 })
    const { x, z, heading } = trip.car
    hold(trip, 3, { go: 1, steer: 1 })
    hold(trip, 5, { brake: 1 })
    expect(trip.car).toMatchObject({ x, z, heading, speed: 0 })
  })
})

describe('the side of the lane', () => {
  /** The lanes, as seen by somebody who drives along them from the square. */
  const lanes = ({ x, z, aheadX, aheadZ }: Approach) => ({
    ahead: { x, z, aheadX, aheadZ },
    left: { x, z, aheadX: aheadZ, aheadZ: -aheadX },
    right: { x, z, aheadX: -aheadZ, aheadZ: aheadX },
    back: { x, z, aheadX: -aheadX, aheadZ: -aheadZ },
  })
  /** Has turned in the square, and drives out along this lane. */
  const turned = (way: 'ahead' | 'left' | 'right' | 'back') => {
    const trip = setOff()
    putCar(trip, -30, LANE)
    hold(trip, 1, { go: 1 })
    const lane = lanes(placeInCarPark(trip).at)[way]
    putCar(trip, 0, 0)
    put(trip.car, lane, -2, LANE)
    trip.car.heading = Math.atan2(lane.aheadX, lane.aheadZ)
    return { trip, lane }
  }

  it.each(['ahead', 'left', 'right', 'back'] as const)(
    'is the one the learner saw while driving along it, after going %s in the square',
    (way) => {
      for (const side of TURNS)
        for (const bay of [14.5, 17.5]) {
          const { trip, lane } = turned(way)
          parkIn(trip, side, { mph: 4, bay, lane })
          expect(trip.course.result?.centre).toEqual({ ...CLEAN, side })
        }
    },
  )

  it.each(['ahead', 'left', 'right', 'back'] as const)(
    'is the same for somebody who reverses in after driving past, %s',
    (way) => {
      for (const side of TURNS) {
        const { trip, lane } = turned(way)
        const out = side === 'left' ? 1 : -1
        hold(trip, 3, { go: 1 })
        stop(trip)
        // Swung round, with the back to the bay.
        put(trip.car, lane, 14.5, 0)
        trip.car.heading = Math.atan2(lane.aheadX, lane.aheadZ) - out * LEFT
        holdUntil(trip, { brake: 1 }, () => leftOf(lane, trip.car.x, trip.car.z) * out >= 6)
        stop(trip)
        hold(trip, 3)
        expect(trip.course.result?.centre).toEqual({ side, forwards: false, inLines: true })
      }
    },
  )

  it('is not changed by swinging out, or by turning a little too far', () => {
    for (const side of TURNS) {
      const trip = setOff()
      const out = side === 'left' ? 1 : -1
      putCar(trip, -26, LANE)
      hold(trip, 1, { go: 1 })
      for (const [ahead, left, angle] of [
        [-19, -out, -0.6 * out],
        [-16, 0, 0.5 * out],
        [-14.5, 2 * out, 1.9 * out],
        [-14.5, 5 * out, 1.6 * out],
      ] as const) {
        putCar(trip, ahead, left, angle)
        trip.car.speed = 1
        hold(trip, FRAME)
      }
      stop(trip)
      hold(trip, 8)
      expect(trip.course.result?.centre?.side).toBe(side)
    }
  })

  it('starts again for somebody who comes in once more', () => {
    const { trip, lane } = turned('back')
    // Out by the gate, turned round on the road, and in again.
    hold(trip, 4, { go: 0.5 })
    expect(aheadOf(lane, trip.car.x, trip.car.z)).toBeGreaterThan(0)
    putCar(trip, -45, LANE)
    hold(trip, FRAME)
    parkIn(trip, 'left', { mph: 4 })
    expect(trip.course.result?.centre).toEqual({ ...CLEAN, side: 'left' })
  })

  it('does not remember how somebody drove at another test centre', () => {
    const { trip } = turned('right')
    hold(trip, 1, { go: 1 })
    const at = trip.course.circle.at as Circus
    // By the roundabout to the next road.
    put(trip.car, at, 0, 13)
    trip.car.speed = 0
    hold(trip, FRAME)
    expect(trip.course.centre).toBeNull()
    put(trip.car, at.centres.left, -30, LANE)
    hold(trip, FRAME)
    // Beside the lane across, where the car has not driven: as seen on the way in.
    putCar(trip, 6.25, 14.5)
    hold(trip, 3)
    expect(trip.course.result?.centre?.side).toBe('left')
  })
})

describe('somebody who does not park at once', () => {
  it('drives past every bay to the fence, and comes back to park', () => {
    const trip = setOff()
    const { car } = trip
    hold(trip, 40, { go: 0.5 })
    expect(car.speed).toBe(0)
    expect(placeInCarPark(trip).ahead).toBeGreaterThan(15)
    hold(trip, 5)
    expect(trip.course.result).toBeNull()
    holdUntil(trip, { brake: 1 }, () => placeInCarPark(trip).ahead <= -30)
    stop(trip)
    parkIn(trip, 'right', { mph: 3 })
    expect(trip.course.result?.centre).toEqual({ ...CLEAN, side: 'right' })
  })

  it.each([
    ['as it is', CENTRE.parkedCars],
    ['with a car in every bay by a gate', FULL],
  ])('is never stuck in the car park %s, however it is driven', { timeout: 60_000 }, (_, cars) => {
    fill(cars)
    let seed = 11
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const trip = setOff()
    const { car, course } = trip
    const round = roundOf(trip)
    let moves = 0
    for (let spot = 0; spot < 60; spot++) {
      const place = [random() * 46 - 23, random() * 46 - 23, random() * 7] as const
      putCar(trip, ...place)
      if (touches(car.x, car.z, car.heading, round)) continue
      for (let change = 0; change < 12; change++) {
        const go = random() < 0.6
        const keys = { go: Number(go), brake: Number(!go), steer: Math.round(random() * 2 - 1) }
        hold(trip, 0.3 + random() * 2, keys)
        expect(touches(car.x, car.z, car.heading, round)).toBe(false)
      }
      expect(course.result).toBeNull()
      stop(trip)
      const from = placeInCarPark(trip)
      expect(findsAWayOut(trip), `stuck at ${from.ahead}, ${from.left}, ${car.heading}`).toBe(true)
      moves++
    }
    expect(moves).toBeGreaterThan(20)
  })

  it('goes back to the roundabout and on to another test centre', () => {
    const trip = toCentre(-1, 'left', 1)
    const first = placeInCarPark(trip).at
    const round = roundOf(trip)
    // Turned round in the road, on the left again.
    putCar(trip, -90, -LANE, Math.PI)
    const at = trip.course.circle.at as Circus
    while (Math.hypot(aheadOf(at, trip.car.x, trip.car.z), leftOf(at, trip.car.x, trip.car.z)) > 24)
      hold(trip, FRAME, { go: trip.car.speed < 10 * MPH ? 1 : 0 })
    expect(trip.course.centre).toBeNull()
    // Round to the third road, and out.
    for (const quarters of [1.5, 2, 2.6]) {
      const gone = (quarters * Math.PI) / 2
      put(trip.car, at, -12.5 * Math.cos(gone), 12.5 * Math.sin(gone))
      hold(trip, FRAME)
      expect(roundOf(trip)).toBe(round)
    }
    put(trip.car, at, LANE, -60)
    trip.car.heading = Math.atan2(-at.aheadZ, at.aheadX)
    trip.car.speed = 0
    hold(trip, FRAME)
    expect(placeInCarPark(trip).at).not.toBe(first)
    // Judged as they came in this time.
    parkIn(trip, 'left', { mph: 4 })
    expect(trip.course.result).toMatchObject({
      roundabout: { took: 1 },
      centre: { ...CLEAN, side: 'left' },
    })
  })
})

describe('the world the car is in', () => {
  it('is the first one until 35 m past the crossroads', () => {
    for (const [, side] of SIDES)
      for (const way of WAYS) {
        const trip = toRoundabout(side, way)
        const { place } = endOf(side).roundabouts[way]
        expect(roundOf(trip)).toBe(place)
      }
    expect(roundOf(newTrip())).toBeNull()
  })

  it.each(ROUTES)('stays the same all the way in the $name, $way and exit $exit', (route) => {
    const trip = toRoundabout(route.side, route.way)
    const round = roundOf(trip)
    const { place, centres } = endOf(route.side).roundabouts[route.way]
    expect(round).toBe(place)
    goRound(trip, route.exit, { mph: 11 })
    const { at } = placeInCarPark(trip)
    expect(Object.values(centres)).toContain(at)
    // Every corner of the road and the car park, and back to the roundabout.
    for (const [ahead, left] of [
      [-100, LANE],
      [-30, LANE],
      [-20, 6],
      [-20, -6],
      [-17, 6],
      [-17, -6],
      [0, 0],
      [20, 6],
      [20, -6],
      [6, 20],
      [-6, 20],
      [6, -20],
      [-6, -20],
      [-30, -LANE],
      [-100, -LANE],
      [-140 + ROUNDABOUT.outerRadius, 0],
    ] as const) {
      put(trip.car, at, ahead, left)
      trip.car.speed = 0
      hold(trip, FRAME)
      expect(roundOf(trip)).toBe(round)
      const taken = inParkedCar(CENTRE.parkedCars, trip.car.x - at.x, trip.car.z - at.z)
      expect(surfaceAt(trip.car.x, trip.car.z, round)).toBe(taken ? 'blocked' : 'road')
    }
  })

  it('is the first one again for somebody back at the crossroads, who may go another way', () => {
    const trip = toCentre(1, 'left', 1)
    const { lights, roundabouts } = ENDS.left
    const go = (at: Approach, ahead: number, left: number) => {
      put(trip.car, at, ahead, left)
      trip.car.speed = 0
      hold(trip, FRAME)
      return roundOf(trip)
    }
    expect(go(roundabouts.left, -104, -LANE)).toBe(roundabouts.left.place)
    expect(go(roundabouts.left, -106, -LANE)).toBeNull()
    expect(go(lights, 0, 0)).toBeNull()
    // The first road and the street, which are as far away as a roundabout.
    expect(go(lights, -100, -LANE)).toBeNull()
    expect(go(lights, -180, -190)).toBeNull()
    expect(go(lights, -180, -30)).toBeNull()
    expect(go(ENDS.right.lights, -60, LANE)).toBeNull()
    expect(go(ENDS.right.lights, LANE, -36)).toBe(ENDS.right.roundabouts.right.place)
    expect(trip.course.result).toBeNull()
    // The drive goes on from there: round again, and to a test centre.
    trip.car.heading = Math.atan2(
      ENDS.right.roundabouts.right.aheadX,
      ENDS.right.roundabouts.right.aheadZ,
    )
    expect(headingAhead(ENDS.right.roundabouts.right, trip.car.heading)).toBeCloseTo(1)
    const at = ENDS.right.roundabouts.right.centres.ahead
    go(at, -80, LANE)
    parkIn(trip, 'right', { mph: 4 })
    expect(trip.course.result?.centre).toEqual({ ...CLEAN, side: 'right' })
  })
})
