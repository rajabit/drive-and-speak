import { blocksDriveway, GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import { CROSSROADS } from '../places'
import type { Next, Way } from '../store'
import { aheadOf, MIDDLE_X, toStopLine } from './approach'
import { flick } from './indicators'
import { staysGreen } from './lights'
import { FRONT, REAR, REAR_AXLE, STEP, sharpest } from './physics'
import type { Orders, Trip } from './trip'

/** The path is for the middle of the back axle, which is the point that goes where the car points. */
const LANE_X = 2.2
/** Where the back axle is when the front of the car is just before the give-way line. */
const LINE_Z = GIVE_WAY_Z - 0.4 - FRONT + REAR_AXLE
const NEAR_LANE = LAYOUT.cross.centreZ - LAYOUT.cross.halfWidth / 2
const FAR_LANE = LAYOUT.cross.centreZ + LAYOUT.cross.halfWidth / 2

const CRUISE = 7.2
const TURN_SPEED = 3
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
/** From the middle of the lane to a hand's width or two from the kerb. */
const TO_KERB = 0.6
const MOVE_OVER_FROM = 17
const MOVE_OVER_TO = 5
/** Left free between the car and somebody's drive. */
const DRIVE_GAP = 1
/** Straight on first, so the back of the car does not swing over the kerb. */
const MOVE_BACK_FROM = 3
const MOVE_BACK_TO = 15
/** After the examiner says to move off. */
const MOVE_OFF_AFTER = 3

const LANE = CROSSROADS.halfWidth / 2
/** To the left it follows the kerb; to the right it goes nearly to the middle before it turns. */
const RADIUS: Record<Turn, number> = { left: CROSSROADS.cornerRadius + LANE, right: 8.3 }
const BEFORE_STOP_LINE = 0.4
/** Never decides further back: the light could be red again by the time it gets there. */
const SETS_OFF_WITHIN = 1
/** Seconds from standing still until the front of the car is over the line. */
const OVER_LINE_IN = 2.5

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
}
export const newPilot = (): Pilot => ({
  reached: REAR_AXLE,
  indicated: 0,
  turn: null,
  stopAt: null,
  rested: 0,
  indicatedLights: 0,
  crossing: false,
})

const radiusOf = (turn: Turn) => (turn === 'left' ? NEAR_LANE : FAR_LANE) - LINE_Z
const sideOf = (turn: Turn) => (turn === 'left' ? 1 : -1)
/** Where the turn at the lights begins, in metres ahead of the middle of the crossroads. */
const turnsAt = (way: Turn) => -sideOf(way) * LANE - RADIUS[way]

/** How far along the path the back axle is when it is so many metres out on the new road. */
const distanceAt = (turn: Turn, out: number) =>
  LINE_Z + radiusOf(turn) * (Math.PI / 2 - 1) + out - sideOf(turn) * LANE_X

type Point = { x: number; z: number }
const here: Point = { x: 0, z: 0 }
const next: Point = { x: 0, z: 0 }

function safePlace(turn: Turn, from: number): number {
  let at = from
  while (blocksDriveway(turn, at + REAR - DRIVE_GAP, at + FRONT + DRIVE_GAP)) at += 0.1
  return at
}

/** How far over to the kerb the path is, this many metres before the stop or, below 0, after it. */
function movedOver(before: number): number {
  const share =
    before > 0
      ? (MOVE_OVER_FROM - before) / (MOVE_OVER_FROM - MOVE_OVER_TO)
      : (MOVE_BACK_TO + before) / (MOVE_BACK_TO - MOVE_BACK_FROM)
  const t = Math.max(0, Math.min(1, share))
  return TO_KERB * t * t * (3 - 2 * t)
}

/**
 * A point on the path, so many metres along it. Straight on, a quarter circle, straight on, and
 * over to the kerb where the car will pull up. The same again at the traffic lights.
 */
function along(
  distance: number,
  turn: Turn | null,
  stopAt: number | null,
  way: Way | null,
  point: Point,
) {
  point.x = LANE_X
  point.z = distance
  if (!turn || distance <= LINE_Z) return
  const radius = radiusOf(turn)
  const side = sideOf(turn)
  const angle = Math.min((distance - LINE_Z) / radius, Math.PI / 2)
  const after = distance - LINE_Z - angle * radius
  point.x = LANE_X + side * (radius * (1 - Math.cos(angle)) + after)
  point.z = LINE_Z + radius * Math.sin(angle)
  if (stopAt !== null) point.z -= side * movedOver(stopAt + REAR_AXLE - Math.abs(point.x))
  if (way === 'left' || way === 'right') alongLights(way, side, point)
}

/** Bends the straight road into the turn at the lights. */
function alongLights(way: Turn, side: number, point: Point) {
  const from = turnsAt(way)
  const past = aheadOf(point.x) - from
  if (past <= 0) return
  const radius = RADIUS[way]
  const angle = Math.min(past / radius, Math.PI / 2)
  const after = past - angle * radius
  const ahead = from + radius * Math.sin(angle)
  const left = LANE + sideOf(way) * (radius * (1 - Math.cos(angle)) + after)
  point.x = side * (MIDDLE_X + ahead)
  point.z = LAYOUT.cross.centreZ - side * left
}

function away(distance: number, { turn, stopAt }: Pilot, way: Way | null, x: number, z: number) {
  along(distance, turn, stopAt, way, here)
  return Math.hypot(here.x - x, here.z - z)
}

/** Drives for the learner: fills `input` and works the indicator. */
export function steerAlong(trip: Trip, { picked, pickedNext, pickedLights }: Orders) {
  const { pilot, car, stalk, input } = trip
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
  while (
    away(pilot.reached + 0.1, pilot, pickedLights, x, z) <
    away(pilot.reached, pilot, pickedLights, x, z)
  )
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

  // The back axle aims at a point further along the path.
  const ahead = Math.max(2.6, car.speed * 0.9)
  along(pilot.reached + ahead, mayGo ? turn : null, pilot.stopAt, pickedLights, next)
  const dx = next.x - x
  const dz = next.z - z
  const beside = dx * Math.cos(car.heading) - dz * Math.sin(car.heading)
  const angle = Math.atan((2 * WHEELBASE * beside) / (dx * dx + dz * dz))
  input.steer = Math.max(-1, Math.min(1, angle / sharpest(car.speed)))

  const wanted =
    turn && mayGo && hasTurned(toLine, turn)
      ? Math.min(speedAfter(out, pilot, pickedNext), speedAtLights(trip, turn, pickedLights))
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
  if (pilot.stopAt === null || (pilot.rested === 0 && course.stage !== 'move-on')) return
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

const hasTurned = (toLine: number, turn: Turn) => -toLine >= 0.95 * radiusOf(turn) * (Math.PI / 2)

/** Up to the line and round the corner. */
function speedBefore(toLine: number, mayGo: boolean): number {
  if (!mayGo) return Math.min(CRUISE, slowFor(toLine))
  if (toLine > 0) return Math.min(CRUISE, Math.sqrt(ROLL_OVER_LINE ** 2 + 2 * SLOWING * toLine))
  return TURN_SPEED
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
  const past = pilot.reached - distanceAt(turn, MIDDLE_X + turnsAt(way))
  return past > 0.95 * RADIUS[way] * (Math.PI / 2) ? CRUISE : TURN_SPEED
}
