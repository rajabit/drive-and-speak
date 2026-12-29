import { describe, expect, it } from 'vitest'
import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import { CROSSROADS } from '../places'
import type { Next, Stage, Way } from '../store'
import { aheadOf, leftOf, MIDDLE_X, toStopLine } from './approach'
import { flick } from './indicators'
import { signalsOf } from './lights'
import { FRONT, type Input, MPH } from './physics'
import { advance, newTrip, type Orders, type Trip } from './trip'

const FRAME = 1 / 60
const KEYS: Orders = {
  driving: true,
  assisted: false,
  picked: null,
  pickedNext: null,
  pickedLights: null,
}
const none = (): Input => ({ go: 0, brake: 0, steer: 0 })

/** Past the junction, before anything parked on the new road: this driver never steers back. */
const TURNED_X = 45

/** Drives like somebody on arrow keys: each key is up or down, nothing in between. */
function learnerTurns(turn: Turn, mph: number, late = 0): Trip {
  const trip = newTrip()
  const { car } = trip
  const side = turn === 'left' ? 1 : -1
  const speed = () => car.speed / MPH
  for (let t = 0; t < 90 && Math.abs(car.x) < TURNED_X; t += FRAME) {
    const keys = none()
    const slow = car.z > 125
    if (speed() < (slow ? mph : 18)) keys.go = 1
    if (speed() > (slow ? mph + 1.5 : 20)) keys.brake = 1
    if (car.z > 110 && trip.stalk.on === 'off' && car.heading === 0) flick(trip.stalk, turn, 0)
    // Holds the key from one point on, and lets go when the car points down the new road.
    if (car.z > 153.5 + late && car.heading * side < 1.4) keys.steer = side
    advance(trip, FRAME, keys, KEYS)
  }
  return trip
}

describe('driving with arrow keys', () => {
  it.each([8, 10, 12])('makes the left turn at %i mph by holding one key', (mph) => {
    const { car, course } = learnerTurns('left', mph)
    expect(course.indicated).toBe('left')
    expect(car.bumps).toBe(0)
    expect(car.x).toBeGreaterThan(TURNED_X - 1)
  })

  it('makes the right turn at 10 mph', () => {
    const { car } = learnerTurns('right', 10)
    expect(car.bumps).toBe(0)
    expect(car.x).toBeLessThan(1 - TURNED_X)
  })

  it('forgives starting the left turn half a car length late', () => {
    const { car } = learnerTurns('left', 8, 2)
    expect(car.bumps).toBe(0)
    expect(car.x).toBeGreaterThan(TURNED_X - 1)
  })

  it('straightens up after a small tap', () => {
    const trip = newTrip()
    trip.car.x = 0
    const drive = (seconds: number, steer: number) => {
      for (let t = 0; t < seconds; t += FRAME)
        advance(trip, FRAME, { go: trip.car.speed < 8 ? 1 : 0, brake: 0, steer }, KEYS)
    }
    drive(3, 0)
    drive(0.25, 1)
    expect(trip.car.heading).toBeGreaterThan(0.01)
    drive(4, 0)
    expect(trip.car.heading).toBeCloseTo(0, 1)
  })

  it('is the same drive at 20 and at 144 frames a second', () => {
    const [slow, fast] = [20, 144].map((rate) => {
      const trip = newTrip()
      const keys = { go: 1, brake: 0, steer: 0 }
      for (let i = 0; i < rate * 6; i++) advance(trip, 1 / rate, keys, KEYS)
      return trip.shown.z
    })
    expect(slow).toBeCloseTo(fast as number, 0)
  })

  it('takes standing still for pulling up, but not pushing against a parked car', () => {
    const parked = LAYOUT.parkedCars.find((car) => car.x > 0 && car.z > GIVE_WAY_Z)
    const trip = newTrip()
    Object.assign(trip.car, { x: 52, z: parked?.z, heading: Math.PI / 2, speed: 3 })
    for (let t = 0; t < 8; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.car.speed).toBe(0)
    expect(trip.course.soFar).toBeNull()
    for (let t = 0; t < 4; t += FRAME) advance(trip, FRAME, none(), KEYS)
    expect(trip.car.bumps).toBe(1)
    expect(trip.course.soFar).toMatchObject({ stop: { side: 'right' } })
  })

  it('lets a learner pull up with the arrow keys', () => {
    const trip = learnerTurns('left', 8)
    for (let t = 0; t < 12 && !trip.course.soFar; t += FRAME)
      advance(
        trip,
        FRAME,
        { ...none(), steer: t < 0.35 ? 1 : 0, brake: t > 1 && trip.car.speed > 0 ? 1 : 0 },
        KEYS,
      )
    expect(trip.car.bumps).toBe(0)
    expect(trip.course.soFar).toMatchObject({ stop: { side: 'left', close: true } })
  })

  it('is stopped by a sign on the pavement', () => {
    const trip = newTrip()
    trip.car.x = 4.1
    for (let t = 0; t < 6; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.car.z + FRONT).toBeLessThan(11.6)
  })
})

const SIDES = [
  ['east', 1],
  ['west', -1],
] as const
const WAYS = ['left', 'right', 'ahead'] as const
const LANE = CROSSROADS.halfWidth / 2

/** In the left lane on the first road, metres from the middle of the crossroads. */
function onTheWay(side: 1 | -1, ahead = -95, mph = 16): Trip {
  const trip = newTrip()
  Object.assign(trip.car, {
    x: side * (MIDDLE_X + ahead),
    z: LAYOUT.cross.centreZ - side * LANE,
    heading: (side * Math.PI) / 2,
    speed: mph * MPH,
  })
  return trip
}

const signal = (trip: Trip) => signalsOf(trip.lights).x
/** Pedals for a speed, as somebody on arrow keys would press them. */
const keepTo = ({ car }: Trip, mph: number): Input => ({
  go: car.speed < mph * MPH ? 1 : 0,
  brake: car.speed > (mph + 1.5) * MPH ? 1 : 0,
  steer: 0,
})

/** Drives up to the light and waits there until it is green. */
function waitForGreen(trip: Trip, way: Way, metres = 1.5) {
  const { car } = trip
  for (let t = 0; t < 60 && signal(trip) !== 'green'; t += FRAME) {
    const toLine = toStopLine(car)
    const keys = keepTo(trip, 16)
    if (car.speed ** 2 / 9 > toLine - metres) keys.go = 0
    if (car.speed ** 2 / 9 > toLine - metres && car.speed > 0) keys.brake = 1
    if (way !== 'ahead' && toLine < 35 && trip.stalk.on === 'off')
      flick(trip.stalk, way, car.heading)
    advance(trip, FRAME, keys, KEYS)
  }
}

/** Holds one key from one point on, until the car points down the new road. */
function crossOver(trip: Trip, way: Way, mph: number) {
  const { car } = trip
  const from = car.heading
  const side = way === 'left' ? 1 : -1
  const start = way === 'left' ? -8 : -5.5
  for (let t = 0; t < 40 && !trip.course.result; t += FRAME) {
    const keys = keepTo(trip, mph)
    if (way !== 'ahead' && aheadOf(car.x) > start && (car.heading - from) * side < 1.4)
      keys.steer = side
    advance(trip, FRAME, keys, KEYS)
  }
}

describe.each(SIDES)('the traffic lights in the %s, with arrow keys', (_, side) => {
  it.each(WAYS)('lets a learner wait for green and go %s', (way) => {
    const trip = onTheWay(side)
    waitForGreen(trip, way)
    expect(trip.car.speed).toBe(0)
    crossOver(trip, way, 9)
    expect(trip.course.result).toMatchObject({
      bumps: 0,
      took: side === 1 ? 'left' : 'right',
      stop: null,
      lights: {
        took: way,
        indicated: way === 'ahead' ? 'off' : way,
        ranRed: false,
        ranAmber: false,
        waited: 'at-line',
        keptLeft: true,
      },
    })
  })

  it('notices a learner who does not stop', () => {
    const trip = onTheWay(side)
    crossOver(trip, 'ahead', 16)
    expect(trip.course.result?.lights).toMatchObject({ ranRed: true, waited: null })
  })

  it('turns green for a learner who stops too far back', () => {
    const trip = onTheWay(side)
    waitForGreen(trip, 'ahead', 25)
    expect(toStopLine(trip.car)).toBeGreaterThan(20)
    crossOver(trip, 'ahead', 16)
    expect(trip.course.result?.lights).toMatchObject({ ranRed: false, waited: null })
  })

  it('does not praise a learner who sleeps and sets off on amber', () => {
    const trip = onTheWay(side)
    waitForGreen(trip, 'ahead')
    while (signal(trip) !== 'amber') advance(trip, FRAME, none(), KEYS)
    crossOver(trip, 'ahead', 12)
    expect(trip.course.result?.lights).toMatchObject({ ranRed: false, ranAmber: true })
  })

  it('goes red again for a learner who sleeps, and then green', () => {
    const trip = onTheWay(side)
    waitForGreen(trip, 'left')
    for (let t = 0; t < 20; t += FRAME) advance(trip, FRAME, none(), KEYS)
    expect(signal(trip)).toBe('red')
    expect(trip.course.result).toBeNull()
    waitForGreen(trip, 'left')
    crossOver(trip, 'left', 9)
    expect(trip.course.result?.lights).toMatchObject({ took: 'left', ranRed: false })
  })

  it('does not forgive a red light when the car goes back over the line', () => {
    const trip = onTheWay(side, -20, 3)
    const back = (brake: number) => ({ ...none(), brake })
    while (toStopLine(trip.car) > -1) advance(trip, FRAME, keepTo(trip, 5), KEYS)
    expect(signal(trip)).toBe('red')
    for (let t = 0; t < 20 && toStopLine(trip.car) < 1; t += FRAME)
      advance(trip, FRAME, back(1), KEYS)
    // The accelerator stops a car that rolls back.
    while (trip.car.speed < 0) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    waitForGreen(trip, 'ahead', 0.2)
    crossOver(trip, 'ahead', 12)
    expect(trip.course.result?.lights.ranRed).toBe(true)
  })

  it.each(WAYS)('stops by itself before the end of the road %s, even from 30 mph', (way) => {
    const trip = onTheWay(side)
    // The first junction is behind the car, and so is the stop line.
    advance(trip, FRAME, none(), KEYS)
    const { car } = trip
    car.x = side * (MIDDLE_X - 9)
    advance(trip, FRAME, none(), KEYS)
    if (way === 'ahead') car.x = side * (MIDDLE_X + 34)
    else {
      const turned = way === 'left' ? 1 : -1
      car.x = side * (MIDDLE_X - turned * LANE)
      car.z = LAYOUT.cross.centreZ - side * turned * 34
      car.heading += (turned * Math.PI) / 2
    }
    car.speed = 30 * MPH
    for (let t = 0; t < 10; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.course.result?.lights).toMatchObject({ took: way, keptLeft: true })
    expect(car.speed).toBe(0)
    expect(car.bumps).toBe(0)
    const out = Math.max(Math.abs(aheadOf(car.x)), Math.abs(leftOf(car.x, car.z)))
    expect(out + FRONT).toBeLessThan(CROSSROADS.reach)
  })

  it('stops by itself after reversing over the finish', () => {
    const trip = onTheWay(side)
    advance(trip, FRAME, none(), KEYS)
    Object.assign(trip.car, { x: side * (MIDDLE_X + 34), speed: 0 })
    trip.car.heading += Math.PI
    for (let t = 0; t < 12; t += FRAME) advance(trip, FRAME, { ...none(), brake: 1 }, KEYS)
    expect(trip.course.result?.lights.took).toBe('ahead')
    expect(trip.car.speed).toBe(0)
    expect(aheadOf(trip.car.x)).toBeLessThan(41)
  })
})

describe('assisted driving', () => {
  const ride = (
    trip: Trip,
    seconds: number,
    picked: Turn | null,
    pickedNext: Next | null = null,
    pickedLights: Way | null = null,
  ) => {
    const orders = { driving: true, assisted: true, picked, pickedNext, pickedLights }
    for (let t = 0; t < seconds; t += FRAME) advance(trip, FRAME, none(), orders)
  }

  const rideTo = (stage: Stage, trip: Trip, picked: Turn, pickedNext: Next | null = null) => {
    while (trip.course.stage !== stage) ride(trip, FRAME, picked, pickedNext)
  }

  it('waits at the give-way line until the learner has chosen', () => {
    const trip = newTrip()
    ride(trip, 60, null)
    expect(trip.car.speed).toBe(0)
    expect(trip.course.stage).toBe('turn')
    const nose = trip.car.z + FRONT
    expect(nose).toBeLessThan(GIVE_WAY_Z)
    expect(nose).toBeGreaterThan(GIVE_WAY_Z - 1.5)
  })

  it.each(['left', 'right'] as const)('then indicates, turns %s and finishes', (turn) => {
    const trip = newTrip()
    ride(trip, 45, null)
    ride(trip, 0.5, turn)
    expect(trip.stalk.on).toBe(turn)
    expect(trip.car.speed).toBe(0)
    ride(trip, 70, turn, 'continue', 'ahead')
    expect(trip.course.result).toEqual({
      took: turn,
      indicated: turn,
      topMph: expect.any(Number),
      bumps: 0,
      gaveWay: true,
      keptLeft: true,
      stop: null,
      lights: {
        took: 'ahead',
        indicated: 'off',
        ranRed: false,
        ranAmber: false,
        waited: 'at-line',
        keptLeft: true,
      },
    })
    expect(trip.course.result?.topMph).toBeLessThanOrEqual(LAYOUT.limitMph)
    expect(trip.stalk.on).toBe('off')
    expect(trip.car.speed).toBe(0)
    const lane = LAYOUT.cross.centreZ + (turn === 'left' ? -1.8 : 1.8)
    expect(Math.abs(trip.car.z - lane)).toBeLessThan(0.5)
  })

  it.each(['left', 'right'] as const)(
    'gives way without waiting when %s is chosen early',
    (turn) => {
      const trip = newTrip()
      ride(trip, 60, turn, 'continue')
      expect(trip.car.bumps).toBe(0)
      expect(trip.course.soFar).toMatchObject({
        took: turn,
        indicated: turn,
        gaveWay: true,
      })
    },
  )

  it.each(['left', 'right'] as const)('waits after a %s turn, then pulls up well', (turn) => {
    const trip = newTrip()
    ride(trip, 80, turn)
    // Standing here is waiting for the learner, not pulling up.
    expect(trip.course.stage).toBe('next')
    expect(trip.car.speed).toBe(0)
    expect(trip.course.soFar).toBeNull()
    while (!trip.course.soFar) ride(trip, FRAME, turn, 'pull-up')
    expect(trip.car.bumps).toBe(0)
    expect(trip.course.soFar?.stop).toEqual({
      side: 'left',
      close: true,
      onKerb: false,
      blocking: false,
      signalled: true,
    })
    expect(Math.abs(Math.cos(trip.car.heading))).toBeLessThan(0.05)
  })

  it.each(['left', 'right'] as const)(
    'pulls up well after a %s turn when the learner chooses at once',
    (turn) => {
      const trip = newTrip()
      while (trip.course.stage !== 'next') ride(trip, FRAME, turn)
      ride(trip, 25, turn, 'pull-up')
      expect(trip.course.soFar?.stop).toMatchObject({
        side: 'left',
        close: true,
        blocking: false,
        signalled: true,
      })
      expect(trip.car.bumps).toBe(0)
    },
  )

  describe.each(['left', 'right'] as const)('at the lights after a %s turn', (turn) => {
    it('waits for the learner through more than one green', () => {
      const trip = newTrip()
      ride(trip, 100, turn, 'continue')
      let greens = 0
      for (let t = 0, last = signal(trip); t < 60; t += FRAME) {
        ride(trip, FRAME, turn, 'continue')
        if (signal(trip) === 'green' && last !== 'green') greens++
        last = signal(trip)
      }
      expect(greens).toBeGreaterThan(1)
      expect(trip.course.stage).toBe('lights')
      expect(trip.car.speed).toBe(0)
      expect(toStopLine(trip.car)).toBeGreaterThan(0)
      expect(toStopLine(trip.car)).toBeLessThan(1)
    })

    it.each(WAYS)('pulls up, moves off by itself and goes %s without a mistake', (way) => {
      const trip = newTrip()
      const { car, course, stalk } = trip
      rideTo('next', trip, turn)
      rideTo('move-on', trip, turn, 'pull-up')
      const stoppedAt = car.x
      ride(trip, 2.5, turn, 'pull-up')
      expect(car.x).toBe(stoppedAt)
      expect(stalk.on).toBe('right')
      ride(trip, 2.5, turn, 'pull-up')
      expect(car.speed).toBeGreaterThan(0)

      rideTo('lights', trip, turn, 'pull-up')
      let before = 'off'
      let sharpestTurn = 0
      for (let t = 0; t < 60; t += FRAME) {
        const { heading } = car
        ride(trip, FRAME, turn, 'pull-up', way)
        if (signal(trip) !== 'green' && signal(trip) !== 'amber' && aheadOf(car.x) < -10)
          expect(toStopLine(car)).toBeGreaterThan(0)
        if (car.speed === 0 && !course.result) before = stalk.on
        sharpestTurn = Math.max(sharpestTurn, (Math.abs(car.heading - heading) / FRAME) * car.speed)
        expect(car.onKerb).not.toContain(true)
      }
      const indicated = way === 'ahead' ? 'off' : way
      expect(before).toBe(indicated)
      // No more than a car full of people would like.
      expect(sharpestTurn).toBeLessThan(2)
      expect(course.result).toMatchObject({
        took: turn,
        bumps: 0,
        stop: { side: 'left', close: true },
        lights: {
          took: way,
          indicated,
          ranRed: false,
          ranAmber: false,
          waited: 'at-line',
          keptLeft: true,
        },
      })
      expect(course.result?.topMph).toBeLessThanOrEqual(CROSSROADS.limitMph)
      expect(stalk.on).toBe('off')
      expect(car.speed).toBe(0)
      const beside = way === 'ahead' ? leftOf(car.x, car.z) : Math.abs(aheadOf(car.x))
      expect(Math.abs(beside - LANE)).toBeLessThan(0.3)
    })
  })

  it.each([0, 4, 8, 9.4, 10, 10.4, 11.5, 12.5, 14, 17])(
    'only crosses on green when the learner chooses %d s after green',
    (late) => {
      const trip = newTrip()
      while (signal(trip) !== 'green') ride(trip, FRAME, 'left', 'continue')
      ride(trip, late, 'left', 'continue')
      ride(trip, 60, 'left', 'continue', 'right')
      expect(trip.course.result?.lights).toMatchObject({
        took: 'right',
        ranRed: false,
        ranAmber: false,
      })
    },
  )
})
