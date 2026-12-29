import { CROSSROADS } from '../places'
import type { Indicator, LightsResult, Signal, Way } from '../store'
import { aheadOf, leftOf, toStopLine } from './approach'
import { BRAKING, type CarState, STEP } from './physics'
import { noticeTurn, TURNING, type Turned, WRONG_SIDE } from './turned'

/** From the middle of the crossroads, along the road the learner took. */
const DONE = 35
/** By here a turn is over, and the car is on the side of the road the learner chose. */
const SETTLED = 18
const TURNS_FROM = CROSSROADS.stopLine + 20
/** Further back than this from the line, nobody would think the car is waiting at it. */
const NEAR_LINE = 4
/** Further back still, the car has stopped for something else. */
const FAR_BACK = 10
/** Seconds before the foot is on the brake. With it, stopping from 20 mph takes 12 m, as in the Highway Code. */
const THINKING = 0.67

/** What has been noticed at the traffic lights so far. */
export type Crossing = Turned & {
  /** The indicator until the middle, for somebody who does not turn. */
  indicatedAhead: Indicator
  overLine: boolean
  ranRed: boolean
  ranAmber: boolean
  waited: LightsResult['waited']
  signal: Signal
  /** There was room to stop when amber came on. */
  couldStop: boolean
  /** Went over the line on the wrong side of the road. */
  arrivedOnRight: boolean
  /** Metres driven forwards on the wrong side, before the line and on the new road. */
  onRight: number
}

export const newCrossing = (): Crossing => ({
  turning: false,
  indicated: 'off',
  indicatedAhead: 'off',
  overLine: false,
  ranRed: false,
  ranAmber: false,
  waited: null,
  signal: 'red',
  couldStop: false,
  arrivedOnRight: false,
  onRight: 0,
})

function wayOut(ahead: number, left: number): Way | null {
  if (ahead >= DONE) return 'ahead'
  if (Math.abs(left) < DONE) return null
  return left > 0 ? 'left' : 'right'
}

/** On the left-hand side, for somebody who took this way. */
function isOnLeft(way: Way, ahead: number, left: number) {
  if (way === 'ahead') return left > 0
  return way === 'left' ? ahead < 0 : ahead > 0
}

/** The road the car is on once it has left the crossroads by the length of a car or so. */
function roadOut(ahead: number, left: number): Way | null {
  if (ahead > SETTLED) return 'ahead'
  if (Math.abs(left) < SETTLED) return null
  return left > 0 ? 'left' : 'right'
}

/** Call after every step near the crossroads. Says what happened once the car is well past it. */
export function watchCrossing(
  crossing: Crossing,
  car: CarState,
  indicator: Indicator,
  signal: Signal,
): LightsResult | null {
  const ahead = aheadOf(car.x)
  const left = leftOf(car.x, car.z)

  const toLine = toStopLine(car)
  const overLine = toLine <= 0
  if (signal === 'amber' && crossing.signal !== 'amber')
    crossing.couldStop = toLine > car.speed * THINKING + car.speed ** 2 / (2 * BRAKING)
  crossing.signal = signal
  if (overLine && !crossing.overLine) {
    if (signal === 'red' || signal === 'red-amber') crossing.ranRed = true
    if (signal === 'amber' && crossing.couldStop) crossing.ranAmber = true
    crossing.arrivedOnRight = left < 0
  }
  crossing.overLine = overLine
  if (car.speed === 0 && signal === 'red' && !overLine) {
    if (toLine <= NEAR_LINE) crossing.waited = 'at-line'
    else if (toLine <= FAR_BACK) crossing.waited ??= 'far-back'
  }

  const road = overLine ? roadOut(ahead, left) : 'ahead'
  if (road && !isOnLeft(road, ahead, left)) crossing.onRight += Math.max(0, car.speed * STEP)

  if (ahead < 0) crossing.indicatedAhead = indicator
  const turning = ahead > -TURNS_FROM && Math.abs(Math.cos(car.heading)) > TURNING
  noticeTurn(crossing, turning, ahead < -CROSSROADS.halfWidth, indicator)

  const took = wayOut(ahead, left)
  if (!took) return null
  return {
    took,
    indicated: took === 'ahead' ? crossing.indicatedAhead : crossing.indicated,
    ranRed: crossing.ranRed,
    ranAmber: crossing.ranAmber,
    waited: crossing.waited,
    keptLeft:
      !crossing.arrivedOnRight && crossing.onRight < WRONG_SIDE && isOnLeft(took, ahead, left),
  }
}
