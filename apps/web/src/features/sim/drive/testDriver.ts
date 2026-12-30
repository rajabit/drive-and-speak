import type { Turn } from '../layout'
import { LAYOUT } from '../layout'
import { CROSSROADS, crossroadsOn } from '../places'
import type { Exit, Indicator, Way } from '../store'
import {
  type Approach,
  aheadOf,
  endAt,
  leftOf,
  type Point,
  put,
  toCircle,
  toStopLine,
} from './approach'
import { outOn } from './circle'
import { flick } from './indicators'
import { signalsOf } from './lights'
import { type Input, MPH, REAR_AXLE } from './physics'
import { advance, newTrip, type Orders, type Trip } from './trip'

/** What the tests share: somebody on arrow keys, each key up or down and nothing in between. */
export const FRAME = 1 / 60
export const KEYS: Orders = {
  driving: true,
  assisted: false,
  picked: null,
  pickedNext: null,
  pickedLights: null,
  pickedExit: null,
  pickedBay: null,
}
export const none = (): Input => ({ go: 0, brake: 0, steer: 0 })

export const SIDES = [
  ['east', 1],
  ['west', -1],
] as const
export type Side = 1 | -1
export const WAYS = ['left', 'right', 'ahead'] as const
export const MIDDLE_X = crossroadsOn('east').x
export const LANE = CROSSROADS.halfWidth / 2

/** In the left lane on the first road, metres from the middle of the crossroads. */
export function onTheWay(side: Side, ahead = -95, mph = 16): Trip {
  const trip = newTrip()
  Object.assign(trip.car, {
    x: side * (MIDDLE_X + ahead),
    z: LAYOUT.cross.centreZ - side * LANE,
    heading: (side * Math.PI) / 2,
    speed: mph * MPH,
  })
  return trip
}

export const signal = (trip: Trip) => signalsOf(trip.lights).x
/** Pedals for a speed, as somebody on arrow keys would press them. */
export const keepTo = ({ car }: Trip, mph: number): Input => ({
  go: car.speed < mph * MPH ? 1 : 0,
  brake: car.speed > (mph + 1.5) * MPH ? 1 : 0,
  steer: 0,
})

/** Metres past the middle of the crossroads, for somebody who has not turned yet. */
export const pastLights = ({ car }: Trip) => aheadOf(endAt(car.x).lights, car.x, car.z)

/** Drives up to the light and waits there until it is green. */
export function waitForGreen(trip: Trip, way: Way, metres = 1.5) {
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
export function crossOver(trip: Trip, way: Way, mph: number) {
  const { car } = trip
  const from = car.heading
  const side = way === 'left' ? 1 : -1
  const start = way === 'left' ? -8 : -5.5
  for (let t = 0; t < 40 && !trip.course.lights; t += FRAME) {
    const keys = keepTo(trip, mph)
    if (way !== 'ahead' && pastLights(trip) > start && (car.heading - from) * side < 1.4)
      keys.steer = side
    advance(trip, FRAME, keys, KEYS)
  }
}

/** Metres ahead of the middle of the roundabout and to the left of it, on the way in. */
export function placeAt({ car, course }: Trip) {
  const { at } = course.circle
  if (!at) throw new Error('not on the way to a roundabout')
  return { at, ahead: aheadOf(at, car.x, car.z), left: leftOf(at, car.x, car.z) }
}

/** A learner who comes out of a turn does not aim for the kerb. */
const AWAY_FROM_KERB = 1.4

/** Where a learner looks while driving to this exit: along the lane, round the island, and out. */
function looksAt(trip: Trip, exit: Exit) {
  const { at, ahead, left } = placeAt(trip)
  const { gone } = trip.course.circle
  const point = { x: 0, z: 0 }
  const last = (exit * Math.PI) / 2
  if (ahead < -19 && gone < 1) put(point, at, ahead + 8, LANE)
  else if (gone < last - 0.7)
    put(point, at, -12.5 * Math.cos(gone + 0.5), 12.5 * Math.sin(gone + 0.5))
  else {
    const out = Math.max(18, outOn(exit, ahead, left) + 7)
    put(
      point,
      at,
      -out * Math.cos(last) - AWAY_FROM_KERB * Math.sin(last),
      out * Math.sin(last) - AWAY_FROM_KERB * Math.cos(last),
    )
  }
  return point
}

/** Somebody looks at the road, presses or lets go of a key, and looks again a little later. */
const LOOKS_EVERY = 0.15
const FAR_ENOUGH_OFF = 0.1

export type Habits = {
  mph: number
  /** At the give-way line. */
  slowsTo?: number
  /** The Highway Code, unless the learner does something else. */
  indicators?: { before: Indicator; leaving: Indicator }
  /** How far past the exit before its own the car is when it indicates to leave, in radians. */
  tells?: number
}

/** The key to press for somebody at `from` who wants to go to a point. */
function keyTo(point: Point, { x, z }: Point, heading: number) {
  const off = Math.atan2(point.x - x, point.z - z) - heading
  const turn = off - Math.round(off / (2 * Math.PI)) * 2 * Math.PI
  return Math.abs(turn) > FAR_ENOUGH_OFF ? Math.sign(turn) : 0
}
const looksAgain = (t: number) =>
  Math.floor(t / LOOKS_EVERY) !== Math.floor((t - FRAME) / LOOKS_EVERY)

/** Steers to an exit with short presses of the arrow keys, until the roundabout is far behind. */
export function goRound(trip: Trip, exit: Exit, habits: Habits) {
  const { car, stalk, course } = trip
  const { mph, slowsTo = mph, tells = 0.1 } = habits
  const indicators = habits.indicators ?? {
    before: exit === 1 ? 'left' : exit === 2 ? 'off' : 'right',
    leaving: 'left',
  }
  const wants = (side: Indicator) => {
    if (side !== 'off' && stalk.on !== side) flick(stalk, side, car.heading)
  }
  let steer = 0
  let signalled = 0
  for (let t = 0; t < 90 && !course.result && course.stage !== 'centre'; t += FRAME) {
    const { at } = placeAt(trip)
    const toLine = toCircle(at, car)
    const { gone, crossed } = course.circle
    if (signalled === 0 && toLine < 30) {
      wants(indicators.before)
      signalled = 1
    }
    if (signalled === 1 && gone > ((exit - 1) * Math.PI) / 2 + tells && crossed) {
      wants(indicators.leaving)
      signalled = 2
    }
    if (looksAgain(t)) steer = keyTo(looksAt(trip, exit), car, car.heading)
    const keys = keepTo(trip, crossed || toLine > 12 ? mph : slowsTo)
    keys.steer = steer
    advance(trip, FRAME, keys, KEYS)
  }
}

/** Over the crossroads this way, and on the road to the roundabout. */
export function toRoundabout(side: Side, way: Way): Trip {
  const trip = onTheWay(side)
  waitForGreen(trip, way)
  crossOver(trip, way, 9)
  return trip
}

/** Metres ahead of the middle of the test centre and to the left of it, on the way in. */
export function placeInCarPark({ car, course: { centre } }: Trip) {
  if (!centre) throw new Error('not on the way to a test centre')
  return { at: centre, ahead: aheadOf(centre, car.x, car.z), left: leftOf(centre, car.x, car.z) }
}

/** The second bay in, and the third, in metres before the middle. */
export const BAYS = [-17.5, -14.5] as const
const TURN_IN = 4.2

export type ParkingHabits = {
  mph: number
  bay?: number
  /** How far to the left of the middle of the lane the back wheels are when the car turns in. */
  from?: number
  /** The lane the car drives along, as seen from there: the one it came in on if left out. */
  lane?: Approach
}

/** Turns into a bay beside the lane with short presses of the arrow keys, and waits there. */
export function parkIn(trip: Trip, side: Turn, habits: ParkingHabits) {
  const { mph, bay = BAYS[1], from = side === 'left' ? -0.8 : LANE } = habits
  const { car, course } = trip
  const at = habits.lane ?? placeInCarPark(trip).at
  const out = side === 'left' ? 1 : -1
  const turnsAt = bay - TURN_IN
  /** Where the back wheels should be, had the road been straight. */
  const wanted = (metres: number): readonly [ahead: number, left: number] => {
    const over = Math.max(0, Math.min(1, (metres - turnsAt) / 10 + 1))
    const angle = Math.max(0, Math.min(Math.PI / 2, (metres - turnsAt) / TURN_IN))
    const after = Math.max(0, metres - turnsAt - angle * TURN_IN)
    return [
      Math.min(metres, turnsAt) + TURN_IN * Math.sin(angle),
      LANE + (from - LANE) * over + out * (TURN_IN * (1 - Math.cos(angle)) + after),
    ]
  }
  const back = { x: 0, z: 0 }
  const point = { x: 0, z: 0 }
  let metres = -100
  let steer = 0
  for (let t = 0; t < 120 && !course.result; t += FRAME) {
    back.x = car.x + REAR_AXLE * Math.sin(car.heading)
    back.z = car.z + REAR_AXLE * Math.cos(car.heading)
    const off = (to: number) => {
      const [ahead, left] = wanted(to)
      return Math.hypot(ahead - aheadOf(at, back.x, back.z), left - leftOf(at, back.x, back.z))
    }
    while (off(metres + 0.05) < off(metres)) metres += 0.05
    if (looksAgain(t)) {
      put(point, at, ...wanted(metres + 2.2))
      steer = keyTo(point, back, car.heading)
    }
    const ahead = aheadOf(at, car.x, car.z)
    const left = leftOf(at, car.x, car.z)
    const keys = keepTo(trip, ahead < -45 ? 15 : mph)
    if (left * out + car.speed ** 2 / 6 > 6.3) {
      keys.go = 0
      keys.brake = car.speed > 0 ? 1 : 0
    }
    keys.steer = steer
    advance(trip, FRAME, keys, KEYS)
  }
}

/** Along that road out of the crossroads and that one out of the roundabout, as far as the examiner's words. */
export function toCentre(side: Side, way: Way, exit: Exit): Trip {
  const trip = toRoundabout(side, way)
  goRound(trip, exit, { mph: 11, slowsTo: 4.5 })
  return trip
}

/** The same drive once more, to go on in another way. */
export function copyOf(trip: Trip): Trip {
  const copy = structuredClone(trip)
  // Places are compared by identity.
  copy.course.circle.at = trip.course.circle.at
  return copy
}
