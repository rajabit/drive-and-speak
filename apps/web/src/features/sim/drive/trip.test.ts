import { describe, expect, it } from 'vitest'
import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import { flick } from './indicators'
import { FRONT, type Input, MPH } from './physics'
import { advance, newTrip, type Orders, type Trip } from './trip'

const FRAME = 1 / 60
const KEYS: Orders = { driving: true, assisted: false, picked: null }
const none = (): Input => ({ go: 0, brake: 0, steer: 0 })

/** Drives like somebody on arrow keys: each key is up or down, nothing in between. */
function learnerTurns(turn: Turn, mph: number, late = 0): Trip {
  const trip = newTrip()
  const { car } = trip
  const side = turn === 'left' ? 1 : -1
  const speed = () => car.speed / MPH
  for (let t = 0; t < 90 && !trip.course.result; t += FRAME) {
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
    expect(course.result).toMatchObject({ took: 'left', indicated: 'left', bumps: 0 })
    expect(car.x).toBeGreaterThan(LAYOUT.finishX - 1)
  })

  it('makes the right turn at 10 mph', () => {
    expect(learnerTurns('right', 10).course.result).toMatchObject({ took: 'right', bumps: 0 })
  })

  it('forgives starting the left turn half a car length late', () => {
    expect(learnerTurns('left', 8, 2).course.result).toMatchObject({ took: 'left', bumps: 0 })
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

  it('stops softly by itself when the drive is over, and does not roll back', () => {
    const trip = learnerTurns('left', 10)
    for (let t = 0; t < 8; t += FRAME) advance(trip, FRAME, { ...none(), go: 1 }, KEYS)
    expect(trip.car.speed).toBe(0)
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
  const ride = (trip: Trip, seconds: number, picked: Turn | null) => {
    for (let t = 0; t < seconds; t += FRAME)
      advance(trip, FRAME, none(), { driving: true, assisted: true, picked })
  }

  it('waits at the give-way line until the learner has chosen', () => {
    const trip = newTrip()
    ride(trip, 60, null)
    expect(trip.car.speed).toBe(0)
    expect(trip.course.instructed).toBe(true)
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
    ride(trip, 30, turn)
    expect(trip.course.result).toEqual({
      took: turn,
      indicated: turn,
      topMph: expect.any(Number),
      bumps: 0,
      gaveWay: true,
      keptLeft: true,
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
      ride(trip, 60, turn)
      expect(trip.course.result).toMatchObject({
        took: turn,
        indicated: turn,
        bumps: 0,
        gaveWay: true,
      })
    },
  )
})
