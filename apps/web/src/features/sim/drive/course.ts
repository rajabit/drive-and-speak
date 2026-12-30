import { blocksDriveway, GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import type {
  DriveResult,
  Indicator,
  LightsResult,
  RoundaboutResult,
  Signal,
  Stage,
  Stop,
} from '../store'
import {
  APART,
  type Approach,
  aheadOf,
  type Circus,
  endAt,
  leftOf,
  TO_CENTRE,
  wayOut,
} from './approach'
import { type Circle, LEFT_BEHIND, newCircle, roundaboutBehind, watchCircle } from './circle'
import { type Crossing, DONE, newCrossing, watchCrossing } from './crossing'
import { type AtLine, gaveWay, NEW_ARRIVAL, notAtLine, noticeLine } from './giveWay'
import { isInLines, newParking, type Parking, parkedAs, watchParking } from './parking'
import { type CarState, FRONT, HALF_WIDTH, MPH, REAR, STEP } from './physics'
import { noticeTurn, TURNING, type Turned, WRONG_SIDE } from './turned'

/** The examiner speaks here: time enough to listen, indicate and slow down. */
const INSTRUCTION_Z = 45
const BEFORE_LINE = 5
const JUNCTION_Z = GIVE_WAY_Z - NEW_ARRIVAL
/** By here the turn is over, and the car is on the side of the road the learner chose. */
const SETTLED_X = 25
/** Standing still this long is pulling up, not a moment to think. */
const PULLED_UP = 2.5
/** Whoever stands crooked in a bay has this long to look at the lines, and then to try again. */
const CROOKED = 7
/** Metres from the kerb. An examiner wants less, but arrow keys are not a steering wheel. */
const CLOSE = 1
/**
 * The examiner speaks here again: the lights are still far enough away to listen first. Up to here
 * the learner can pull up.
 */
const LIGHTS_X = 95
/** The examiner speaks of the roundabout this far past the middle of the crossroads. */
const ROUNDABOUT_FROM = 45
/** And of the test centre this far past the middle of the roundabout. */
const CENTRE_FROM = 45

/** What has been noticed on this drive so far. */
export type Course = Turned &
  AtLine & {
    stage: Stage
    topSpeed: number
    /** Arrived at the junction on the wrong side of the road. */
    arrivedOnRight: boolean
    /** Metres driven forwards on the wrong side, up to the traffic lights. */
    onRight: number
    lastZ: number
    /** On the left-hand side of the new road. */
    leftAfterTurn: boolean | null
    still: number
    signalled: boolean
    /** The first junction and the stop, once the car has pulled up on the new road or driven on. */
    soFar: Omit<DriveResult, 'topMph' | 'bumps' | 'lights' | 'roundabout' | 'centre'> | null
    crossing: Crossing
    /** The traffic lights, once the car has left them behind. */
    lights: LightsResult | null
    circle: Circle
    /** The first roundabout the car has left behind. */
    roundabout: RoundaboutResult | null
    /** The test centre on the road the car is on, once it is well past a roundabout. */
    centre: Approach | null
    parking: Parking
    /** Filled in once the car is parked, or has left the roundabout the way it came. */
    result: DriveResult | null
  }

export const newCourse = (): Course => ({
  stage: 'move-off',
  indicated: 'off',
  turning: false,
  ...notAtLine(),
  topSpeed: 0,
  arrivedOnRight: false,
  onRight: 0,
  lastZ: LAYOUT.start.z,
  leftAfterTurn: null,
  still: 0,
  signalled: false,
  soFar: null,
  crossing: newCrossing(),
  lights: null,
  circle: newCircle(),
  roundabout: null,
  centre: null,
  parking: newParking(),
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

/** From the start to the new road. */
function watchFirstTurn(course: Course, car: CarState, indicator: Indicator) {
  const speed = Math.abs(car.speed)
  if (course.stage === 'move-off' && car.z >= INSTRUCTION_Z) course.stage = 'turn'

  // Read until the line comes near: after that a right turn may cross the middle.
  if (car.z < GIVE_WAY_Z - BEFORE_LINE - FRONT) {
    course.arrivedOnRight = car.x < 0
    if (car.x < 0) course.onRight += Math.max(0, car.z - course.lastZ)
  }
  course.lastZ = car.z

  noticeLine(course, GIVE_WAY_Z - car.z - FRONT * Math.cos(car.heading), speed)

  const turning = car.z > JUNCTION_Z && Math.abs(Math.sin(car.heading)) > TURNING
  noticeTurn(course, turning, car.z < GIVE_WAY_Z, indicator)

  const out = Math.abs(car.x)
  if (out < LAYOUT.speakAgainX) return
  course.stage = 'next'
  if (out >= SETTLED_X) {
    course.leftAfterTurn ??= onLeft(car)
    if (!onLeft(car)) course.onRight += Math.max(0, car.speed * STEP)
  }

  // As the car stops, not later: an indicator switched on afterwards told nobody anything.
  if (speed > 0) course.signalled = indicator === 'left'
  const stopped = course.still >= PULLED_UP
  if (!stopped && out < LIGHTS_X) return
  if (stopped) course.stage = 'move-on'
  course.soFar = {
    took: tookBy(car),
    indicated: course.indicated,
    gaveWay: gaveWay(course),
    keptLeft:
      !course.arrivedOnRight &&
      course.onRight < WRONG_SIDE &&
      (course.leftAfterTurn ?? onLeft(car)),
    stop: stopped ? stopOf(car, course.signalled) : null,
  }
}

/**
 * The roundabout the car is on its way to or has passed, or null for somebody who went back. `from`:
 * the one so far. It stays until the car is at the crossroads again: which places there are depends
 * on it, and a test centre stands where, without it, there is the street or another roundabout.
 */
function roundaboutFor({ x, z }: CarState, from: Circus | null): Circus | null {
  const { lights, roundabouts } = endAt(x)
  const ahead = aheadOf(lights, x, z)
  const left = leftOf(lights, x, z)
  if (from && Math.max(Math.abs(ahead), Math.abs(left)) >= DONE) return from
  // Down the first street a car is far to the side of the crossroads too.
  if (Math.abs(x) < LAYOUT.cross.reachX) return null
  const way = wayOut(ahead, left, DONE)
  return way && roundabouts[way]
}

function centreFor(at: Circus | null, { x, z }: CarState): Approach | null {
  const way = at && wayOut(aheadOf(at, x, z), leftOf(at, x, z), LEFT_BEHIND)
  return way && at.centres[way]
}

/**
 * Call after every step of the car. `waiting`: the car stands still because the learner has not
 * chosen yet, which is not pulling up. `signal`: what the learner's traffic light shows.
 */
export function watch(
  course: Course,
  car: CarState,
  indicator: Indicator,
  waiting = false,
  signal: Signal = 'red',
) {
  if (course.result) return
  course.topSpeed = Math.max(course.topSpeed, Math.abs(car.speed))
  // Pushing against something it has hit is not pulling up either.
  const resting = car.speed === 0 && car.accelerator === 0 && !waiting
  course.still = resting ? course.still + STEP : 0

  if (!course.soFar) watchFirstTurn(course, car, indicator)
  if (!course.soFar) return

  if (!course.lights) {
    const out = Math.abs(car.x)
    if (out >= LIGHTS_X) course.stage = 'lights'
    if (out >= LAYOUT.cross.reachX)
      course.lights = watchCrossing(course.crossing, car, indicator, signal)
  }
  if (!course.lights) return

  const { circle, parking } = course
  const at = roundaboutFor(car, circle.at)
  watchCircle(circle, at, car, indicator)
  course.roundabout ??= roundaboutBehind(circle, car)
  const { roundabout } = course
  if (!roundabout) {
    if (at && aheadOf(at, car.x, car.z) >= ROUNDABOUT_FROM - APART) course.stage = 'roundabout'
    return
  }

  const centre = centreFor(at, car)
  course.centre = centre
  if (centre && aheadOf(centre, car.x, car.z) >= CENTRE_FROM - TO_CENTRE) course.stage = 'centre'
  watchParking(parking, centre, car)
  const parked =
    centre &&
    parking.inBay &&
    course.still >= PULLED_UP &&
    (course.still >= CROOKED || isInLines(centre, car))
  if (!parked && roundabout.took !== 4) return
  course.result = {
    ...course.soFar,
    topMph: Math.round(course.topSpeed / MPH),
    bumps: car.bumps,
    lights: course.lights,
    roundabout,
    centre: parked ? parkedAs(parking, centre, car) : null,
  }
}
