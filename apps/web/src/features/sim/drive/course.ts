import { blocksDriveway, GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import type { DriveResult, Indicator, Stage, Stop } from '../store'
import { type CarState, FRONT, HALF_WIDTH, MPH, REAR, STEP } from './physics'

/** The examiner speaks here: time enough to listen, indicate and slow down. */
const INSTRUCTION_Z = 45
/** Slow enough to stop if somebody comes. */
const GIVE_WAY_SPEED = 5.5 * MPH
const BEFORE_LINE = 5
const AFTER_LINE = 1
/** Pointing this far from straight on, near the end of the road, is the start of the turn. */
const TURNING = 0.26
const JUNCTION_Z = GIVE_WAY_Z - 20
/** Metres on the wrong side that still count as a small mistake. */
const WRONG_SIDE = 10
/** By here the turn is over, and the car is on the side of the road the learner chose. */
const SETTLED_X = 25
/** Standing still this long is pulling up, not a moment to think. */
const PULLED_UP = 2.5
/** Metres from the kerb. An examiner wants less, but arrow keys are not a steering wheel. */
const CLOSE = 1

/** What has been noticed on this drive so far. */
export type Course = {
  stage: Stage
  indicated: Indicator
  turning: boolean
  slowestAtLine: number
  /** Past the line: slowing down or reversing back over it now is not giving way. */
  crossed: boolean
  topSpeed: number
  /** Arrived at the junction on the wrong side of the road. */
  arrivedOnRight: boolean
  /** Metres driven forwards on the wrong side before the junction. */
  onRight: number
  lastZ: number
  /** On the left-hand side of the new road. */
  leftAfterTurn: boolean | null
  still: number
  signalled: boolean
  /** Filled in once the car has pulled up on the new road, or driven on to the end of it. */
  result: DriveResult | null
}

export const newCourse = (): Course => ({
  stage: 'move-off',
  indicated: 'off',
  turning: false,
  slowestAtLine: Number.POSITIVE_INFINITY,
  crossed: false,
  topSpeed: 0,
  arrivedOnRight: false,
  onRight: 0,
  lastZ: LAYOUT.start.z,
  leftAfterTurn: null,
  still: 0,
  signalled: false,
  result: null,
})

const tookBy = (car: CarState): Turn => (car.x > 0 ? 'left' : 'right')
const onLeft = (car: CarState) => car.z < LAYOUT.cross.centreZ === (tookBy(car) === 'left')

function stopOf(car: CarState, signalled: boolean): Stop {
  const took = tookBy(car)
  const left = onLeft(car)
  const out = Math.abs(car.x)
  const onKerb = car.onKerb.includes(true)
  const fromKerb = LAYOUT.cross.halfWidth - Math.abs(car.z - LAYOUT.cross.centreZ) - HALF_WIDTH
  return {
    side: left ? 'left' : 'right',
    close: !onKerb && fromKerb < CLOSE,
    onKerb,
    blocking: left && blocksDriveway(took, out + REAR, out + FRONT),
    signalled,
  }
}

/**
 * Call after every step of the car. `waiting`: the car stands still because the learner has not
 * chosen yet, which is not pulling up.
 */
export function watch(course: Course, car: CarState, indicator: Indicator, waiting = false) {
  if (course.result) return
  const speed = Math.abs(car.speed)
  course.topSpeed = Math.max(course.topSpeed, speed)
  if (course.stage === 'move-off' && car.z >= INSTRUCTION_Z) course.stage = 'turn'

  // Read until the line comes near: after that a right turn may cross the middle.
  if (car.z < GIVE_WAY_Z - BEFORE_LINE - FRONT) {
    course.arrivedOnRight = car.x < 0
    if (car.x < 0) course.onRight += Math.max(0, car.z - course.lastZ)
  }
  course.lastZ = car.z

  const nose = car.z + FRONT * Math.cos(car.heading)
  if (nose < JUNCTION_Z) {
    // Went back up the street, so this will be a new arrival.
    course.crossed = false
    course.slowestAtLine = Number.POSITIVE_INFINITY
  } else if (nose >= GIVE_WAY_Z + AFTER_LINE) course.crossed = true
  else if (nose > GIVE_WAY_Z - BEFORE_LINE && !course.crossed)
    course.slowestAtLine = Math.min(course.slowestAtLine, speed)

  const turning = car.z > JUNCTION_Z && Math.abs(Math.sin(car.heading)) > TURNING
  if (turning && !course.turning) course.indicated = indicator
  // Straightening up before the line was only a wobble; after it, the turn has been made.
  if (turning || car.z < GIVE_WAY_Z) course.turning = turning

  const out = Math.abs(car.x)
  if (out < LAYOUT.speakAgainX) return
  course.stage = 'next'
  if (out >= SETTLED_X) course.leftAfterTurn ??= onLeft(car)

  // As the car stops, not later: an indicator switched on afterwards told nobody anything.
  if (speed > 0) course.signalled = indicator === 'left'
  // Pushing against something it has hit is not pulling up either.
  const resting = speed === 0 && car.accelerator === 0 && !waiting
  course.still = resting ? course.still + STEP : 0
  const stopped = course.still >= PULLED_UP
  if (!stopped && out < LAYOUT.finishX) return
  course.result = {
    took: tookBy(car),
    indicated: course.indicated,
    topMph: Math.round(course.topSpeed / MPH),
    bumps: car.bumps,
    gaveWay: course.slowestAtLine <= GIVE_WAY_SPEED,
    keptLeft:
      !course.arrivedOnRight &&
      course.onRight < WRONG_SIDE &&
      (course.leftAfterTurn ?? onLeft(car)),
    stop: stopped ? stopOf(car, course.signalled) : null,
  }
}
