import type { Turn } from '../layout'
import type { Place } from '../places'
import type { Exit, Next, Way } from '../store'
import type { Approach } from './approach'
import { newPilot, type Pilot, steerAlong } from './autopilot'
import { roomAhead } from './circle'
import { type Course, newCourse, watch } from './course'
import { cancelAfterTurn, type Stalk } from './indicators'
import { changeLights, type Lights, newLights, signalsOf } from './lights'
import { BRAKING, type CarState, carAtStart, type Input, STEP, step } from './physics'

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
  lights: Lights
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
  pickedLights: Way | null
  pickedExit: Exit | null
  pickedBay: Turn | null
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
    lights: newLights(),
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

/** The roundabout that decides which places there are: see `placesFrom`. */
export const roundOf = ({ course }: Trip): Place | null => course.circle.at?.place ?? null

/** Gently, but before the end of the road the learner took from the roundabout. */
function brakeToStop(car: CarState, at: Approach): number {
  const room = Math.max(1, roomAhead(at, car) - 1)
  return Math.min(1, Math.max(0.35, car.speed ** 2 / (2 * BRAKING * room)))
}

/** Moves the drive on. `keys` is what the learner holds down. */
export function advance(trip: Trip, seconds: number, keys: Readonly<Input>, orders: Orders) {
  const { car, stalk, course, lights, input, before, shown } = trip
  trip.spare += Math.min(seconds, LONGEST_FRAME)
  while (trip.spare >= STEP) {
    trip.spare -= STEP
    for (const key of POSE) before[key] = car[key]
    if (course.result || !orders.driving) {
      // Going backwards, the accelerator is what slows the car down.
      const back = car.speed < 0
      input.go = back ? 0.35 : 0
      input.steer = straighten(car)
      // The car only still moves here after the roundabout.
      input.brake = car.speed > 0 ? brakeToStop(car, course.circle.at as Approach) : 0
    } else if (orders.assisted) steerAlong(trip, orders)
    else {
      input.go = keys.go
      input.brake = keys.brake
      // On the circle the road has no direction to go back to.
      input.steer = keys.steer || (course.circle.circling ? 0 : straighten(car))
    }
    step(car, input, roundOf(trip))
    cancelAfterTurn(stalk, car, course.circle.circling)
    if (!orders.driving) continue
    changeLights(lights, car)
    watch(course, car, stalk.on, orders.assisted && !orders.pickedNext, signalsOf(lights).x)
  }
  const share = trip.spare / STEP
  for (const key of POSE) shown[key] = before[key] + (car[key] - before[key]) * share
}
