import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import { flick, type Stalk } from './indicators'
import { type CarState, FRONT, type Input, REAR_AXLE, STEP, sharpest } from './physics'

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

export type Pilot = { reached: number; indicated: number; turn: Turn | null }
export const newPilot = (): Pilot => ({ reached: REAR_AXLE, indicated: 0, turn: null })

const radiusOf = (turn: Turn) => (turn === 'left' ? NEAR_LANE : FAR_LANE) - LINE_Z

type Point = { x: number; z: number }
const here: Point = { x: 0, z: 0 }
const next: Point = { x: 0, z: 0 }

/** A point on the path, so many metres along it. Straight on, a quarter circle, straight on. */
function along(distance: number, turn: Turn | null, point: Point) {
  point.x = LANE_X
  point.z = distance
  if (!turn || distance <= LINE_Z) return
  const radius = radiusOf(turn)
  const side = turn === 'left' ? 1 : -1
  const angle = Math.min((distance - LINE_Z) / radius, Math.PI / 2)
  const after = distance - LINE_Z - angle * radius
  point.x = LANE_X + side * (radius * (1 - Math.cos(angle)) + after)
  point.z = LINE_Z + radius * Math.sin(angle)
}

function away(distance: number, turn: Turn | null, x: number, z: number) {
  along(distance, turn, here)
  return Math.hypot(here.x - x, here.z - z)
}

/** Drives for the learner: fills `input` and works the indicator. `picked` is the way they chose. */
export function steerAlong(
  pilot: Pilot,
  car: CarState,
  stalk: Stalk,
  picked: Turn | null,
  input: Input,
) {
  // Once over the line it is too late to change one's mind.
  if (pilot.reached < LINE_Z - 1) pilot.turn = picked
  else pilot.turn ??= picked
  const { turn } = pilot
  const x = car.x + REAR_AXLE * Math.sin(car.heading)
  const z = car.z + REAR_AXLE * Math.cos(car.heading)
  while (away(pilot.reached + 0.1, turn, x, z) < away(pilot.reached, turn, x, z))
    pilot.reached += 0.1

  const toLine = LINE_Z - pilot.reached
  if (turn && toLine < INDICATE_BEFORE && toLine > -1 && stalk.on !== turn) {
    flick(stalk, turn, car.heading)
    pilot.indicated = 0
  }
  if (turn && stalk.on === turn) pilot.indicated += STEP
  const mayGo = turn !== null && pilot.indicated > INDICATE_FOR

  // The back axle aims at a point further along the path.
  const ahead = Math.max(2.6, car.speed * 0.9)
  along(pilot.reached + ahead, mayGo ? turn : null, next)
  const dx = next.x - x
  const dz = next.z - z
  const beside = dx * Math.cos(car.heading) - dz * Math.sin(car.heading)
  const angle = Math.atan((2 * WHEELBASE * beside) / (dx * dx + dz * dz))
  input.steer = Math.max(-1, Math.min(1, angle / sharpest(car.speed)))

  const wanted = speedAt(toLine, turn, mayGo)
  const faster = wanted - car.speed
  input.go = Math.max(0, Math.min(0.7, faster * 0.8))
  // Let go once the car stands still, or it would take the brake as a wish to go back.
  input.brake = car.speed > 0 && faster < -0.05 ? Math.min(0.6, -faster * 0.9) : 0
  if (wanted === 0) {
    input.go = 0
    input.brake = car.speed > 0 ? 0.3 : 0
  }
}

function speedAt(toLine: number, turn: Turn | null, mayGo: boolean): number {
  if (!mayGo) return toLine < 0.05 ? 0 : Math.min(CRUISE, Math.sqrt(2 * SLOWING * toLine))
  if (toLine > 0) return Math.min(CRUISE, Math.sqrt(ROLL_OVER_LINE ** 2 + 2 * SLOWING * toLine))
  const turned = -toLine / ((radiusOf(turn as Turn) * Math.PI) / 2)
  return turned < 0.95 ? TURN_SPEED : CRUISE
}
