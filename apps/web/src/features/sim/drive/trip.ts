import { LAYOUT, type Turn } from '../layout'
import type { Next } from '../store'
import { newPilot, type Pilot, steerAlong } from './autopilot'
import { type Course, newCourse, watch } from './course'
import { cancelAfterTurn, type Stalk } from './indicators'
import { BRAKING, type CarState, carAtStart, FRONT, type Input, STEP, step } from './physics'

/** After a long pause the car goes on from where it was, instead of jumping ahead. */
const LONGEST_FRAME = 0.1
/** Within this of straight on, letting go of the arrow keys also straightens the car up. */
const NEARLY_STRAIGHT = 0.2
const MOVING = 1.5

type Pose = Pick<CarState, 'x' | 'z' | 'heading' | 'lift' | 'pitch' | 'roll'>
const POSE = ['x', 'z', 'heading', 'lift', 'pitch', 'roll'] as const

/** One drive, from the start to where the car stops. */
export type Trip = {
  car: CarState
  stalk: Stalk
  course: Course
  pilot: Pilot
  input: Input
  /** Where to draw the car: between the last two steps, or it would tremble on some screens. */
  shown: Pose
  before: Pose
  spare: number
}

export type Orders = {
  driving: boolean
  assisted: boolean
  picked: Turn | null
  pickedNext: Next | null
}

const poseOf = ({ x, z, heading, lift, pitch, roll }: Pose): Pose => ({
  x,
  z,
  heading,
  lift,
  pitch,
  roll,
})

export function newTrip(): Trip {
  const car = carAtStart()
  return {
    car,
    stalk: { on: 'off', heading: car.heading },
    course: newCourse(),
    pilot: newPilot(),
    input: { go: 0, brake: 0, steer: 0 },
    shown: poseOf(car),
    before: poseOf(car),
    spare: 0,
  }
}

/** A gentle turn back to the direction of the road. A beginner's small mistakes stay small. */
export function straighten(car: CarState): number {
  if (car.speed < MOVING) return 0
  const quarter = Math.PI / 2
  const off = car.heading - Math.round(car.heading / quarter) * quarter
  return Math.abs(off) < NEARLY_STRAIGHT ? Math.max(-0.4, Math.min(0.4, -off * 2.5)) : 0
}

/** Gently, but before the houses at the end of the road. */
function brakeToStop(car: CarState): number {
  const room = Math.max(1, LAYOUT.cross.reachX - FRONT - 1 - Math.abs(car.x))
  return Math.min(1, Math.max(0.35, car.speed ** 2 / (2 * BRAKING * room)))
}

/** Moves the drive on. `keys` is what the learner holds down. */
export function advance(trip: Trip, seconds: number, keys: Readonly<Input>, orders: Orders) {
  const { car, stalk, course, input, before, shown } = trip
  trip.spare += Math.min(seconds, LONGEST_FRAME)
  while (trip.spare >= STEP) {
    trip.spare -= STEP
    for (const key of POSE) before[key] = car[key]
    if (course.result || !orders.driving) {
      // Going backwards, the accelerator is what slows the car down.
      const back = car.speed < 0
      input.go = back ? 0.35 : 0
      input.steer = straighten(car)
      input.brake = car.speed > 0 ? brakeToStop(car) : 0
    } else if (orders.assisted) steerAlong(trip.pilot, car, stalk, orders, input)
    else {
      input.go = keys.go
      input.brake = keys.brake
      input.steer = keys.steer || straighten(car)
    }
    step(car, input)
    cancelAfterTurn(stalk, car)
    if (orders.driving) watch(course, car, stalk.on, orders.assisted && !orders.pickedNext)
  }
  const share = trip.spare / STEP
  for (const key of POSE) shown[key] = before[key] + (car[key] - before[key]) * share
}
