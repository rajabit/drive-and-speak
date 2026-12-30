import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import { CROSSROADS } from '../places'
import type { Exit, Way } from '../store'
import {
  APART,
  type Approach,
  aheadOf,
  type Circus,
  ENDS,
  type Point,
  put,
  TO_CENTRE,
} from './approach'
import type { Bay } from './parking'
import { FRONT, REAR_AXLE } from './physics'

/** The path is for the middle of the back axle, which is the point that goes where the car points. */
const LANE_X = 2.2
/** Where the back axle is when the front of the car is just before the give-way line. */
export const LINE_Z = GIVE_WAY_Z - 0.4 - FRONT + REAR_AXLE
const NEAR_LANE = LAYOUT.cross.centreZ - LAYOUT.cross.halfWidth / 2
const FAR_LANE = LAYOUT.cross.centreZ + LAYOUT.cross.halfWidth / 2

/** From the middle of the lane to a hand's width or two from the kerb. */
const TO_KERB = 0.6
const MOVE_OVER_FROM = 17
const MOVE_OVER_TO = 5
/** Straight on first, so the back of the car does not swing over the kerb. */
const MOVE_BACK_FROM = 3
export const MOVE_BACK_TO = 15

const LANE = CROSSROADS.halfWidth / 2
/** To the left it follows the kerb; to the right it goes nearly to the middle before it turns. */
const RADIUS: Record<Turn, number> = { left: CROSSROADS.cornerRadius + LANE, right: 8.3 }

/** Round the island, with room on both sides. */
const ROUND = 12.5
/** The curve from the lane into the circle, and out of it again. */
const BEND = 15
/** Where that curve begins, in metres from the middle, and how far it turns. */
const BENDS_AT = Math.sqrt((BEND + ROUND) ** 2 - (BEND + LANE) ** 2)
const BEND_ANGLE = Math.asin(BENDS_AT / (BEND + ROUND))
/** How far round the car is when that curve touches the circle. */
const JOINS = Math.PI / 2 - BEND_ANGLE

/** Nearly as tight as the car can turn, which is 3.6 m. */
const INTO_BAY = 3.65
/**
 * Where it turns from, to the left of the middle of the lane: over to the other side first, or it
 * would drive over the line of the next bay.
 */
const SWING: Record<Turn, number> = { left: -2.25, right: 2.4 }
const SWING_IN = 13

const radiusOf = (turn: Turn) => (turn === 'left' ? NEAR_LANE : FAR_LANE) - LINE_Z
const sideOf = (turn: Turn) => (turn === 'left' ? 1 : -1)
/** Where the turn at the lights begins, in metres ahead of the middle of the crossroads. */
const turnsAt = (way: Turn) => -sideOf(way) * LANE - RADIUS[way]

/** From the first junction to the middle of the crossroads. */
const MIDDLE_OUT = LAYOUT.cross.reachX + CROSSROADS.reach
/** How far along the path the back axle is when it is so many metres out on the new road. */
const distanceAt = (turn: Turn, out: number) =>
  LINE_Z + radiusOf(turn) * (Math.PI / 2 - 1) + out - sideOf(turn) * LANE_X

export const hasTurned = (reached: number, turn: Turn) =>
  reached - LINE_Z >= 0.95 * radiusOf(turn) * (Math.PI / 2)
export const hasTurnedAtLights = (reached: number, turn: Turn, way: Turn) =>
  reached - distanceAt(turn, MIDDLE_OUT + turnsAt(way)) > 0.95 * RADIUS[way] * (Math.PI / 2)

/** How far over to the kerb the path is, this many metres before the stop or, below 0, after it. */
function movedOver(before: number): number {
  const share =
    before > 0
      ? (MOVE_OVER_FROM - before) / (MOVE_OVER_FROM - MOVE_OVER_TO)
      : (MOVE_BACK_TO + before) / (MOVE_BACK_TO - MOVE_BACK_FROM)
  const t = Math.max(0, Math.min(1, share))
  return TO_KERB * t * t * (3 - 2 * t)
}

/** What the learner has chosen so far, from the crossroads on. */
type Chosen = { pickedLights: Way | null; pickedExit: Exit | null }
/** What the pilot makes of the rest: where to pull up, and which bay to park in. */
type Plan = { turn: Turn | null; stopAt: number | null; bay: Bay | null }

/**
 * A point on the path, so many metres along it. Straight on, a quarter circle, straight on, and
 * over to the kerb where the car will pull up. Then the same again at the traffic lights, round
 * the roundabout after them, and into a bay at the test centre.
 */
export function along(
  distance: number,
  { turn, stopAt, bay }: Plan,
  { pickedLights: way, pickedExit }: Chosen,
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
  if (!way) return
  const { lights, roundabouts } = ENDS[turn]
  const past = alongLights(aheadOf(lights, point.x, point.z), way, lights, point)
  // Until the learner has chosen the car waits at the line, and the way in is the same for all.
  if (past > 0) alongCircle(past - APART, pickedExit ?? 4, bay, roundabouts[way], point)
}

/**
 * Bends the straight road into the turn at the lights. Says how many metres past the middle of the
 * crossroads this is on the new road, or 0 for a place before that.
 */
function alongLights(straight: number, way: Way, at: Approach, point: Point): number {
  if (way === 'ahead') return Math.max(0, straight)
  const from = turnsAt(way)
  const past = straight - from
  if (past <= 0) return 0
  const radius = RADIUS[way]
  const angle = Math.min(past / radius, Math.PI / 2)
  const after = past - angle * radius
  const beside = radius * (1 - Math.cos(angle)) + after
  put(point, at, from + radius * Math.sin(angle), LANE + sideOf(way) * beside)
  return after > 0 ? sideOf(way) * LANE + beside : 0
}

/** Metres from the middle of the roundabout along the road in, and to the left of its middle. */
const wayIn = { out: 0, beside: 0 }
/** `past`: metres along the curve from the lane into the circle. */
function curveIn(past: number) {
  const angle = Math.max(0, past) / BEND
  wayIn.out = BENDS_AT - BEND * Math.sin(angle) - Math.min(0, past)
  wayIn.beside = LANE + BEND * (1 - Math.cos(angle))
}

/** Metres round the circle between the two curves. */
const roundTo = (exit: Exit) => ROUND * ((exit * Math.PI) / 2 - 2 * JOINS)
const BEND_LENGTH = BEND * BEND_ANGLE

/** `straight`: metres ahead of the middle, had the road gone straight on. */
function alongCircle(straight: number, exit: Exit, bay: Bay | null, at: Circus, point: Point) {
  const past = straight + BENDS_AT
  const onCircle = past - BEND_LENGTH
  if (onCircle <= 0) {
    curveIn(past)
    put(point, at, -wayIn.out, wayIn.beside)
  } else if (onCircle < roundTo(exit)) {
    const gone = JOINS + onCircle / ROUND
    put(point, at, -ROUND * Math.cos(gone), ROUND * Math.sin(gone))
  } else {
    // The way out is the way in seen in a mirror.
    curveIn(BEND_LENGTH - (onCircle - roundTo(exit)))
    const { out, beside } = wayIn
    const sin = Math.sin((exit * Math.PI) / 2)
    const cos = Math.cos((exit * Math.PI) / 2)
    put(point, at, -out * cos - beside * sin, out * sin - beside * cos)
    if (bay && exit !== 4) alongBay(out - TO_CENTRE, bay, at.centres[ROADS[exit]], point)
  }
}

/** The road each exit leads to, seen from the way in. */
const ROADS = { 1: 'left', 2: 'ahead', 3: 'right' } as const

/** `straight`: metres ahead of the middle of the test centre, had the car stayed in its lane. */
function alongBay(straight: number, { side, ahead }: Bay, at: Approach, point: Point) {
  const turnsFrom = ahead - INTO_BAY
  const share = Math.max(0, Math.min(1, (straight - turnsFrom) / SWING_IN + 1))
  const left = LANE + (SWING[side] - LANE) * share * share * (3 - 2 * share)
  const past = Math.max(0, straight - turnsFrom)
  const angle = Math.min(past / INTO_BAY, Math.PI / 2)
  const beside = INTO_BAY * (1 - Math.cos(angle)) + past - angle * INTO_BAY
  put(
    point,
    at,
    Math.min(straight, turnsFrom) + INTO_BAY * Math.sin(angle),
    left + sideOf(side) * beside,
  )
}
