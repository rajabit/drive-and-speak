import type { Turn } from '../layout'
import { CENTRE, CROSSROADS, crossroadsOn, PLACES, type Place, ROUNDABOUT } from '../places'
import type { Way } from '../store'
import { type CarState, FRONT } from './physics'

/**
 * A place as somebody sees it on the way there. Learners come to them from every side; measured
 * from the middle, in metres ahead and to the left as they arrive, all are the same, so everything
 * else is written once.
 */
export type Approach = {
  x: number
  z: number
  /** One metre ahead, in the world. */
  aheadX: number
  aheadZ: number
}

export const aheadOf = (at: Approach, x: number, z: number) =>
  (x - at.x) * at.aheadX + (z - at.z) * at.aheadZ
export const leftOf = (at: Approach, x: number, z: number) =>
  (x - at.x) * at.aheadZ - (z - at.z) * at.aheadX

/** How much of each metre driven goes ahead, and how much to the left. */
export const headingAhead = (at: Approach, heading: number) =>
  Math.sin(heading) * at.aheadX + Math.cos(heading) * at.aheadZ
export const headingLeft = (at: Approach, heading: number) =>
  Math.sin(heading) * at.aheadZ - Math.cos(heading) * at.aheadX

export type Point = { x: number; z: number }
export function put(point: Point, at: Approach, ahead: number, left: number) {
  point.x = at.x + ahead * at.aheadX + left * at.aheadZ
  point.z = at.z + ahead * at.aheadZ - left * at.aheadX
}

/** From the middle of a crossroads to the middle of the roundabout on each road out of it. */
export const APART = CROSSROADS.reach + ROUNDABOUT.reach
/** From there to the middle of the test centre on each road on. */
export const TO_CENTRE = ROUNDABOUT.reach + CENTRE.reach

/** `place`: the roundabout itself. `centres`: the test centre beyond it on each road on. */
export type Circus = Approach & { place: Place; centres: Record<Way, Approach> }
type End = { lights: Approach; roundabouts: Record<Way, Circus> }

/** What somebody comes to who leaves a place by this road, so many metres from middle to middle. */
function beyond({ x, z, aheadX, aheadZ }: Approach, way: Way, metres: number): Approach {
  const [toX, toZ] =
    way === 'ahead' ? [aheadX, aheadZ] : way === 'left' ? [aheadZ, -aheadX] : [-aheadZ, aheadX]
  return { x: x + metres * toX, z: z + metres * toZ, aheadX: toX, aheadZ: toZ }
}

const onEachRoad = <T>(make: (way: Way) => T): Record<Way, T> => ({
  ahead: make('ahead'),
  left: make('left'),
  right: make('right'),
})

function endOn(side: 'west' | 'east'): End {
  const { x, z } = crossroadsOn(side)
  const lights = { x, z, aheadX: side === 'east' ? 1 : -1, aheadZ: 0 }
  const roundabouts = onEachRoad((way) => {
    const at = beyond(lights, way, APART)
    return {
      ...at,
      place: PLACES.find((place) => place.x === at.x && place.z === at.z) as Place,
      centres: onEachRoad((on) => beyond(at, on, TO_CENTRE)),
    }
  })
  return { lights, roundabouts }
}

/** What each first turn leads to. */
export const ENDS: Record<Turn, End> = { left: endOn('east'), right: endOn('west') }
/** Everything on the left, up to the last bay of each test centre, is at x > 0. */
export const endAt = (x: number) => (x > 0 ? ENDS.left : ENDS.right)

/** The road out of a junction that a place is on or beyond, so many metres from the middle or more. */
export function wayOut(ahead: number, left: number, metres: number): Way | null {
  const beside = Math.abs(left)
  if (ahead >= metres && ahead > beside) return 'ahead'
  if (beside < metres || beside < Math.abs(ahead)) return null
  return left > 0 ? 'left' : 'right'
}

/** From the front of the car to the stop line. Negative once it is over. */
export function toStopLine({ x, z, heading }: CarState) {
  const { lights } = endAt(x)
  return -CROSSROADS.stopLine - aheadOf(lights, x, z) - FRONT * headingAhead(lights, heading)
}

/** From the front of the car to the edge of the circle, where somebody on the way in gives way. */
export function toCircle(at: Approach, { x, z, heading }: CarState) {
  const ahead = aheadOf(at, x, z) + FRONT * headingAhead(at, heading)
  const left = leftOf(at, x, z) + FRONT * headingLeft(at, heading)
  return Math.hypot(ahead, left) - ROUNDABOUT.giveWayRadius
}
