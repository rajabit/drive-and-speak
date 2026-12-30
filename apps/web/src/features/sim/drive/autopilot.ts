import { blocksDriveway, type Turn } from '../layout'
import { CENTRE, ROUNDABOUT } from '../places'
import type { Exit, Indicator, Next, Way } from '../store'
import { type Approach, aheadOf, leftOf, type Point, toCircle, toStopLine } from './approach'
import { flick } from './indicators'
import { staysGreen } from './lights'
import { type Bay, freeBay } from './parking'
import { along, hasTurned, hasTurnedAtLights, LINE_Z, MOVE_BACK_TO } from './path'
import { type CarState, FRONT, REAR, REAR_AXLE, STEP, sharpest } from './physics'
import type { Orders, Trip } from './trip'

const CRUISE = 7.2
const TURN_SPEED = 3
/** Round the island: about 9 mph. */
const CIRCLE_SPEED = 4.2
/** Slow enough to have given way, when the learner chose early. */
const ROLL_OVER_LINE = 2.1
const SLOWING = 1.1
const INDICATE_BEFORE = 35
/** Other people need a moment to see the indicator. */
const INDICATE_FOR = 1.2
const WHEELBASE = 2.56
/** Time to listen and choose after the turn. */
const LISTENING_SPEED = 4
/** Waits here for the learner's choice: the next safe place is still ahead. */
const WAIT_X = 62
/** Metres needed to signal, move over and stop without a jolt. */
const PULL_UP_IN = 20
/** Left free between the car and somebody's drive. */
const DRIVE_GAP = 1
/** After the examiner says to move off. */
const MOVE_OFF_AFTER = 3

const BEFORE_STOP_LINE = 0.4
/** Never decides further back: the light could be red again by the time it gets there. */
const SETS_OFF_WITHIN = 1
/** The back of the car is out of the circle too, and so is the curve after it. */
const CLEAR = ROUNDABOUT.outerRadius + 7
/** Seconds from standing still until the front of the car is over the line. */
const OVER_LINE_IN = 2.5

/** The front of the car waits here for the learner's choice, before the middle of the test centre. */
const BEFORE_GATE = CENTRE.gate + 4.5
const PARK_SPEED = 1.8
/** The middle of the bay, from the middle of the lane. */
const PARKED = CENTRE.halfWidth + CENTRE.bays.length / 2
/** The curves in the car park are short, and looking further ahead would cut the corner. */
const LOOKS_AHEAD_PARKING = 1

export type Pilot = {
  reached: number
  indicated: number
  turn: Turn | null
  /** Where the middle of the car will be once pulled up, in metres from the junction. */
  stopAt: number | null
  /** Seconds since the examiner said to move off again. */
  rested: number
  /** Seconds it has indicated for the traffic lights. */
  indicatedLights: number
  /** Has set off from the lights, so amber does not stop it half over the line. */
  crossing: boolean
  /** Seconds it has indicated for the roundabout. */
  indicatedExit: number
  /** Where it will park, once the learner has chosen a side. */
  bay: Bay | null
  /** Seconds it has indicated for the bay. */
  indicatedBay: number
}
export const newPilot = (): Pilot => ({
  reached: REAR_AXLE,
  indicated: 0,
  turn: null,
  stopAt: null,
  rested: 0,
  indicatedLights: 0,
  crossing: false,
  indicatedExit: 0,
  bay: null,
  indicatedBay: 0,
})

/** Straight on to the first line. */
const BEFORE_CHOICE = { turn: null, stopAt: null, bay: null }

const here: Point = { x: 0, z: 0 }
const next: Point = { x: 0, z: 0 }

function safePlace(turn: Turn, from: number): number {
  let at = from
  while (blocksDriveway(turn, at + REAR - DRIVE_GAP, at + FRONT + DRIVE_GAP)) at += 0.1
  return at
}

/** From the back axle to the path, so many metres along it. */
function away(distance: number, pilot: Pilot, orders: Orders, x: number, z: number) {
  along(distance, pilot, orders, here)
  return Math.hypot(here.x - x, here.z - z)
}

/** Drives for the learner: fills `input` and works the indicator. */
export function steerAlong(trip: Trip, orders: Orders) {
  const { pilot, car, stalk, input } = trip
  const { picked, pickedNext, pickedLights, pickedExit, pickedBay } = orders
  // Once over the line it is too late to change one's mind.
  if (pilot.reached < LINE_Z - 1) pilot.turn = picked
  else pilot.turn ??= picked
  const { turn } = pilot
  const x = car.x + REAR_AXLE * Math.sin(car.heading)
  const z = car.z + REAR_AXLE * Math.cos(car.heading)
  const out = Math.abs(car.x)
  if (turn && pickedNext === 'pull-up' && pilot.stopAt === null) {
    pilot.stopAt = safePlace(turn, out + PULL_UP_IN)
    if (stalk.on !== 'left') flick(stalk, 'left', car.heading)
  }
  while (away(pilot.reached + 0.1, pilot, orders, x, z) < away(pilot.reached, pilot, orders, x, z))
    pilot.reached += 0.1

  const toLine = LINE_Z - pilot.reached
  if (turn && toLine < INDICATE_BEFORE && toLine > -1 && stalk.on !== turn) {
    flick(stalk, turn, car.heading)
    pilot.indicated = 0
  }
  if (turn && stalk.on === turn) pilot.indicated += STEP
  const mayGo = turn !== null && pilot.indicated > INDICATE_FOR
  moveOff(trip)
  useLights(trip, pickedLights)
  signalAtCircle(trip, pickedExit)
  chooseBay(trip, pickedBay)

  // The back axle aims at a point further along the path.
  const ahead = pilot.bay ? LOOKS_AHEAD_PARKING : Math.max(2.6, car.speed * 0.9)
  along(pilot.reached + ahead, mayGo ? pilot : BEFORE_CHOICE, orders, next)
  const dx = next.x - x
  const dz = next.z - z
  const beside = dx * Math.cos(car.heading) - dz * Math.sin(car.heading)
  const angle = Math.atan((2 * WHEELBASE * beside) / (dx * dx + dz * dz))
  input.steer = Math.max(-1, Math.min(1, angle / sharpest(car.speed)))

  const wanted =
    turn && mayGo && hasTurned(pilot.reached, turn)
      ? Math.min(
          speedAfter(out, pilot, pickedNext),
          speedAtLights(trip, turn, pickedLights),
          speedAtCircle(trip, pickedExit),
          speedAtCentre(trip),
        )
      : speedBefore(toLine, mayGo)
  const faster = wanted - car.speed
  input.go = Math.max(0, Math.min(0.7, faster * 0.8))
  // Let go once the car stands still, or it would take the brake as a wish to go back.
  input.brake = car.speed > 0 && faster < -0.05 ? Math.min(0.6, -faster * 0.9) : 0
  if (wanted === 0) {
    input.go = 0
    input.brake = car.speed > 0 ? 0.3 : 0
  }
}

/** Lets others know before the car leaves the kerb, until it is back in its lane. */
function moveOff({ pilot, course, car, stalk }: Trip) {
  // Beyond the crossroads the road can come back as near to the first junction as the stop was.
  if (pilot.crossing || pilot.stopAt === null || (pilot.rested === 0 && course.stage !== 'move-on'))
    return
  const past = Math.abs(car.x) - pilot.stopAt
  // From here on the indicator is for the traffic lights.
  if (past > 2 * MOVE_BACK_TO) return
  pilot.rested += STEP
  const tells = pilot.rested > MOVE_OFF_AFTER - INDICATE_FOR && past < MOVE_BACK_TO
  stalk.on = tells ? 'right' : 'off'
}

/** Indicates, and sets off when the light is green and the learner has chosen. */
function useLights({ pilot, car, stalk, lights }: Trip, way: Way | null) {
  const toStop = toStopLine(car) - BEFORE_STOP_LINE
  if (!way || pilot.crossing || toStop > INDICATE_BEFORE) return
  if (way !== 'ahead') {
    if (stalk.on !== way) flick(stalk, way, car.heading)
    pilot.indicatedLights += STEP
  }
  const told = way === 'ahead' || pilot.indicatedLights > INDICATE_FOR
  if (told && toStop < SETS_OFF_WITHIN && staysGreen(lights, OVER_LINE_IN)) pilot.crossing = true
}

const slowFor = (metres: number) => (metres < 0.05 ? 0 : Math.sqrt(2 * SLOWING * metres))

/** Slowly enough at the line to have given way. */
const rollOver = (toLine: number) =>
  Math.min(CRUISE, Math.sqrt(ROLL_OVER_LINE ** 2 + 2 * SLOWING * Math.max(0, toLine)))

/** Up to the line and round the corner. */
function speedBefore(toLine: number, mayGo: boolean): number {
  if (!mayGo) return Math.min(CRUISE, slowFor(toLine))
  return toLine > 0 ? rollOver(toLine) : TURN_SPEED
}

/** On the new road, where the examiner speaks again. */
function speedAfter(out: number, { stopAt, rested }: Pilot, pickedNext: Next | null): number {
  if (rested > MOVE_OFF_AFTER) return CRUISE
  if (stopAt !== null) return Math.min(CRUISE, slowFor(stopAt - out))
  return pickedNext ? CRUISE : Math.min(LISTENING_SPEED, slowFor(WAIT_X - out))
}

/** Up to the stop line, and round the corner. */
function speedAtLights({ pilot, car }: Trip, turn: Turn, way: Way | null): number {
  if (!pilot.crossing) return slowFor(toStopLine(car) - BEFORE_STOP_LINE)
  if (!way || way === 'ahead') return CRUISE
  return hasTurnedAtLights(pilot.reached, turn, way) ? CRUISE : TURN_SPEED
}

/** The Highway Code: on the way in for the exit one wants, and to the left after the exit before it. */
function indicatorFor(exit: Exit, quarters: number): Indicator {
  if (quarters > exit - 1) return 'left'
  if (exit === 1) return 'left'
  return exit === 2 ? 'off' : 'right'
}

/** Whether the car has gone round to its exit and out of the circle again. */
function isOut({ course: { circle }, car }: Trip, exit: Exit): boolean {
  if (!circle.at || circle.gone < ((exit - 0.5) * Math.PI) / 2) return false
  const ahead = aheadOf(circle.at, car.x, car.z)
  return Math.hypot(ahead, leftOf(circle.at, car.x, car.z)) > CLEAR
}

function signalAtCircle(trip: Trip, exit: Exit | null) {
  const { pilot, car, stalk, course } = trip
  const { at, gone } = course.circle
  if (!exit || !at || toCircle(at, car) > INDICATE_BEFORE) return
  stalk.on = isOut(trip, exit) ? 'off' : indicatorFor(exit, gone / (Math.PI / 2))
  // Going round swings the car both ways, and that must not switch it off.
  stalk.heading = car.heading
  pilot.indicatedExit += STEP
}

/** Up to the give-way line, round the circle and out of it. */
function speedAtCircle(trip: Trip, exit: Exit | null): number {
  const { circle } = trip.course
  if (!circle.at) return CRUISE
  if (!circle.crossed) {
    const toLine = toCircle(circle.at, trip.car)
    const mayEnter = exit === 2 || trip.pilot.indicatedExit > INDICATE_FOR
    return mayEnter ? rollOver(toLine) : slowFor(toLine - BEFORE_STOP_LINE)
  }
  return exit && isOut(trip, exit) ? CRUISE : CIRCLE_SPEED
}

/** Metres from the front of the car to where it waits, on the way to the test centre. */
const toGate = (at: Approach, car: CarState) => -aheadOf(at, car.x, car.z) - FRONT - BEFORE_GATE

/** Once the examiner has spoken of the car park. */
function chooseBay({ pilot, car, stalk, course: { stage, centre } }: Trip, side: Turn | null) {
  if (!side || !centre || stage !== 'centre' || toGate(centre, car) > INDICATE_BEFORE) return
  if (!pilot.bay) {
    pilot.bay = freeBay(centre, side)
    if (stalk.on !== side) flick(stalk, side, car.heading)
  }
  pilot.indicatedBay += STEP
}

/** Up to the gate, and into the bay. */
function speedAtCentre({ pilot, car, course: { centre } }: Trip): number {
  if (!centre) return CRUISE
  const { bay } = pilot
  const toWait = toGate(centre, car)
  if (!bay || pilot.indicatedBay < INDICATE_FOR) return slowFor(toWait)
  const into = leftOf(centre, car.x, car.z) * (bay.side === 'left' ? 1 : -1)
  return Math.min(
    Math.sqrt(PARK_SPEED ** 2 + 2 * SLOWING * Math.max(0, toWait)),
    slowFor(PARKED - into),
  )
}
