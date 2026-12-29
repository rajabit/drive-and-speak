import { GIVE_WAY_Z, LAYOUT } from '../layout'
import type { DriveResult, Indicator } from '../store'
import { type CarState, FRONT, MPH } from './physics'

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

/** What has been noticed on this drive so far. */
export type Course = {
  instructed: boolean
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
  /** Filled in once the car is well down the road across the end. */
  result: DriveResult | null
}

export const newCourse = (): Course => ({
  instructed: false,
  indicated: 'off',
  turning: false,
  slowestAtLine: Number.POSITIVE_INFINITY,
  crossed: false,
  topSpeed: 0,
  arrivedOnRight: false,
  onRight: 0,
  lastZ: LAYOUT.start.z,
  result: null,
})

/** Call after every step of the car. */
export function watch(course: Course, car: CarState, indicator: Indicator) {
  if (course.result) return
  const speed = Math.abs(car.speed)
  course.topSpeed = Math.max(course.topSpeed, speed)
  if (car.z >= INSTRUCTION_Z) course.instructed = true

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

  if (Math.abs(car.x) < LAYOUT.finishX) return
  const took = car.x > 0 ? 'left' : 'right'
  const nearSide = car.z < LAYOUT.cross.centreZ
  course.result = {
    took,
    indicated: course.indicated,
    topMph: Math.round(course.topSpeed / MPH),
    bumps: car.bumps,
    gaveWay: course.slowestAtLine <= GIVE_WAY_SPEED,
    keptLeft:
      !course.arrivedOnRight && course.onRight < WRONG_SIDE && nearSide === (took === 'left'),
  }
}
