import { ROUNDABOUT } from '../places'
import type { Exit, Indicator, RoundaboutResult } from '../store'
import {
  type Approach,
  aheadOf,
  type Circus,
  headingAhead,
  headingLeft,
  leftOf,
  toCircle,
} from './approach'
import { type AtLine, gaveWay, NEW_ARRIVAL, notAtLine, noticeLine } from './giveWay'
import { type CarState, FRONT, STEP } from './physics'
import { WRONG_SIDE } from './turned'

/** The roundabout is over here, so many metres from the middle on the road the learner left by. */
export const LEFT_BEHIND = 40
/** Nearer the middle than this, a car is going in, going round or going out. */
const CLEAR = ROUNDABOUT.outerRadius + 4
/** By here it is out, and on the side of the road the learner chose. */
const SETTLED = ROUNDABOUT.outerRadius + 6
const QUARTER = Math.PI / 2
/** Going round the wrong way for less than this, about two car lengths, is a small mistake. */
const WRONG_WAY = 0.6
/**
 * As it comes to the exit before its own, a car may begin to indicate: half a second early at
 * 11 mph. Before that, others would think it leaves there.
 */
const TOO_SOON = 0.2

/** What has been noticed at the roundabout so far. */
export type Circle = AtLine & {
  /** The roundabout the car is on its way to, or at. */
  at: Circus | null
  /**
   * How far round the middle the car has gone, clockwise from the road it came in on, in radians: a
   * quarter for each exit. It goes on counting after a full circle.
   */
  gone: number
  /** On the circle or in its mouth, where the road runs in no particular direction. */
  circling: boolean
  /** How far it has gone round anticlockwise. */
  wrongWay: number
  overLine: boolean
  indicated: Indicator
  /** The left indicator is on, or was when the front of the car came out of the circle. */
  leftOn: boolean
  /** How far round the car was when that indicator last came on, and when it was last on. */
  leftOnFrom: number
  leftOnAt: number
  arrivedOnRight: boolean
  /** Metres driven on the wrong side, on the way in and on the way out. */
  onRight: number
}

export const newCircle = (): Circle => ({
  ...notAtLine(),
  at: null,
  gone: 0,
  circling: false,
  wrongWay: 0,
  overLine: false,
  indicated: 'off',
  leftOn: false,
  leftOnFrom: Number.NaN,
  leftOnAt: Number.NaN,
  arrivedOnRight: false,
  onRight: 0,
})

/** Metres from the middle along the road at this many quarters, and to the left of its middle going out. */
export const outOn = (quarters: number, ahead: number, left: number) =>
  left * Math.sin(quarters * QUARTER) - ahead * Math.cos(quarters * QUARTER)
export const besideOn = (quarters: number, ahead: number, left: number) =>
  -ahead * Math.sin(quarters * QUARTER) - left * Math.cos(quarters * QUARTER)

const exitOf = (quarters: number) => (((quarters % 4) + 4) % 4 || 4) as Exit

/** Whether the left indicator came on after the exit before this one, and not sooner. */
function signalledOff({ leftOn, leftOnFrom, leftOnAt }: Circle, quarters: number) {
  // Before the first exit there is no other: the indicator from the way in stays on.
  if (Math.abs(quarters) === 1) return leftOn
  const exitBefore = (Math.abs(quarters) - 1) * QUARTER
  const way = Math.sign(quarters)
  return leftOnFrom * way > exitBefore - TOO_SOON && leftOnAt * way > exitBefore
}

/**
 * Call after every step once the car has left the crossroads. `at`: the roundabout ahead or behind,
 * or null for somebody who went back.
 */
export function watchCircle(
  circle: Circle,
  at: Circus | null,
  car: CarState,
  indicator: Indicator,
) {
  if (at !== circle.at) Object.assign(circle, newCircle(), { at })
  if (!at) return
  const ahead = aheadOf(at, car.x, car.z)
  const left = leftOf(at, car.x, car.z)
  const driven = Math.max(0, car.speed * STEP)
  const toLine = toCircle(at, car)

  const round = Math.atan2(left, -ahead) - circle.gone
  const further = round - Math.round(round / (4 * QUARTER)) * 4 * QUARTER
  circle.gone += further
  circle.circling = Math.hypot(ahead, left) < CLEAR
  if (circle.circling) {
    circle.wrongWay += Math.max(0, -further)
    if (indicator === 'left') {
      if (!circle.leftOn) circle.leftOnFrom = circle.gone
      circle.leftOn = true
      circle.leftOnAt = circle.gone
    } else if (toLine < 0) circle.leftOn = false
  }

  if (Math.abs(circle.gone) < QUARTER / 2) {
    // Reversed out or turned round without taking an exit, so this will be a new arrival.
    if (circle.crossed && toLine > NEW_ARRIVAL) Object.assign(circle, newCircle(), { at })
    noticeLine(circle, toLine, Math.abs(car.speed))
    const overLine = toLine <= 0
    if (overLine && !circle.overLine) {
      circle.indicated = indicator
      circle.arrivedOnRight = left < 0
    }
    circle.overLine = overLine
    // Somebody who drives back to the crossroads is on the left there.
    if (!overLine && left < 0 && headingAhead(at, car.heading) > 0) circle.onRight += driven
  }

  const quarters = Math.round(circle.gone / QUARTER)
  const out = outOn(quarters, ahead, left)
  if (quarters === 0 || out < SETTLED) return
  const goesOut = outOn(quarters, headingAhead(at, car.heading), headingLeft(at, car.heading)) > 0
  if (besideOn(quarters, ahead, left) < 0 && goesOut) circle.onRight += driven
}

/** What happened, once the car is well past the roundabout. */
export function roundaboutBehind(circle: Circle, { x, z }: CarState): RoundaboutResult | null {
  const { at } = circle
  const quarters = Math.round(circle.gone / QUARTER)
  if (!at || quarters === 0) return null
  const ahead = aheadOf(at, x, z)
  const left = leftOf(at, x, z)
  if (outOn(quarters, ahead, left) < LEFT_BEHIND) return null
  return {
    took: exitOf(quarters),
    indicated: circle.indicated,
    signalledOff: signalledOff(circle, quarters),
    gaveWay: gaveWay(circle),
    clockwise: circle.wrongWay < WRONG_WAY,
    keptLeft:
      !circle.arrivedOnRight && circle.onRight < WRONG_SIDE && besideOn(quarters, ahead, left) > 0,
  }
}

/** Metres in front of the car on the road out of the roundabout. */
export const roomAhead = (at: Approach, { x, z }: CarState) =>
  ROUNDABOUT.reach - FRONT - Math.max(Math.abs(aheadOf(at, x, z)), Math.abs(leftOf(at, x, z)))
