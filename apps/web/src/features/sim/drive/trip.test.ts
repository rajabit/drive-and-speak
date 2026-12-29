import { describe, expect, it } from 'vitest'
import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import type { Next } from '../store'
import { flick } from './indicators'
import { FRONT, type Input, MPH } from './physics'
import { advance, newTrip, type Orders, type Trip } from './trip'

const FRAME = 1 / 60
const KEYS: Orders = { driving: true, assisted: false, picked: null, pickedNext: null }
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
    expect(trip.course.result).toBeNull()
    for (let t = 0; t < 4; t += FRAME) advance(trip, FRAME, none(), KEYS)
    expect(trip.course.result).toMatchObject({ bumps: 1, stop: { side: 'right' } })
  })

  it('lets a learner pull up with the arrow keys', () => {
    const trip = learnerTurns('left', 8)
    for (let t = 0; t < 12 && !trip.course.result; t += FRAME)
      advance(
        trip,
        FRAME,
        { ...none(), steer: t < 0.35 ? 1 : 0, brake: t > 1 && trip.car.speed > 0 ? 1 : 0 },
        KEYS,
      )
    expect(trip.course.result).toMatchObject({ bumps: 0, stop: { side: 'left', close: true } })
  })

  it('stops softly by itself when the drive is over, and does not roll back', () => {
    const trip = newTrip()
    Object.assign(trip.car, { x: LAYOUT.finishX - 1, z: 158.2, heading: Math.PI / 2, speed: 8 })
    for (let t = 0; t < 8; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.course.result?.stop).toBeNull()
    expect(trip.car.speed).toBe(0)
  })

  it('stops before the houses at the end of the road, even from 30 mph', () => {
    const trip = newTrip()
    const speed = 30 * MPH
    Object.assign(trip.car, { x: LAYOUT.finishX - 1, z: 158.2, heading: Math.PI / 2, speed })
    for (let t = 0; t < 8; t += FRAME) advance(trip, FRAME, none(), KEYS)
    expect(trip.car.speed).toBe(0)
    expect(trip.car.bumps).toBe(0)
  })

  it('stops by itself after reversing over the finish', () => {
    const trip = newTrip()
    Object.assign(trip.car, { x: LAYOUT.finishX - 1, z: 158.2, heading: -Math.PI / 2 })
    for (let t = 0; t < 12; t += FRAME) advance(trip, FRAME, { ...none(), brake: 1 }, KEYS)
    expect(trip.course.result?.took).toBe('left')
    expect(trip.car.speed).toBe(0)
    expect(trip.car.x).toBeLessThan(LAYOUT.finishX + 6)
  })

  it('is stopped by a sign on the pavement', () => {
    const trip = newTrip()
    trip.car.x = 4.1
    for (let t = 0; t < 6; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.car.z + FRONT).toBeLessThan(11.6)
  })
})

describe('assisted driving', () => {
  const ride = (
    trip: Trip,
    seconds: number,
    picked: Turn | null,
    pickedNext: Next | null = null,
  ) => {
    for (let t = 0; t < seconds; t += FRAME)
      advance(trip, FRAME, none(), { driving: true, assisted: true, picked, pickedNext })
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
    ride(trip, 40, turn, 'continue')
    expect(trip.course.result).toEqual({
      took: turn,
      indicated: turn,
      topMph: expect.any(Number),
      bumps: 0,
      gaveWay: true,
      keptLeft: true,
      stop: null,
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
      expect(trip.course.result).toMatchObject({
        took: turn,
        indicated: turn,
        bumps: 0,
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
    expect(trip.course.result).toBeNull()
    ride(trip, 25, turn, 'pull-up')
    expect(trip.car.bumps).toBe(0)
    expect(trip.course.result?.stop).toEqual({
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
      expect(trip.course.result?.stop).toMatchObject({
        side: 'left',
        close: true,
        blocking: false,
        signalled: true,
      })
      expect(trip.car.bumps).toBe(0)
    },
  )
})
