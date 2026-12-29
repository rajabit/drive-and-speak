import data from './layout.json'

/**
 * The one street both Blender (`assets-src/street`) and the browser build on: read here, never
 * copied. Metres, Y up. The learner starts near the origin facing +Z, so left is +X, and the road
 * ends at a T-junction with a road that runs along X.
 *
 * A heading is a three.js `rotation.y`: 0 faces +Z and a positive one has turned left.
 */
export const LAYOUT = data

export type Turn = 'left' | 'right'
export type Surface = 'road' | 'pavement' | 'blocked'

const { street, cross, cornerRadius, pavementWidth, parkedCars, posts } = data
/** Where the learner must give way: the near edge of the road across the end. */
export const GIVE_WAY_Z = cross.centreZ - cross.halfWidth

/** Parked cars are the same size as the learner's. */
const PARKED_HALF_WIDTH = 0.9
const PARKED_HALF_LENGTH = 2.05

/** Wider than the real poles: the car feels its way with points 0.4 m apart. */
const POST_HALF_WIDTH = 0.25

function onRoad(x: number, z: number, wider = 0): boolean {
  const across = Math.abs(x)
  if (Math.abs(z - cross.centreZ) <= cross.halfWidth + wider) return across <= cross.reachX
  if (z > cross.centreZ || z < street.fromZ) return false
  if (across <= street.halfWidth + wider) return true
  // The rounded corners: road between the two kerb lines and the curve that joins them.
  const dx = street.halfWidth + cornerRadius - across
  const dz = z - (GIVE_WAY_Z - cornerRadius)
  return dx > 0 && dz > 0 && Math.hypot(dx, dz) >= cornerRadius - wider
}

type Spot = { x: number; z: number }

/** Plain loops here: the car feels the ground thousands of times a second. */
export function inParkedCar(
  cars: readonly (Spot & { heading: number })[],
  x: number,
  z: number,
): boolean {
  for (const car of cars) {
    const turn = (car.heading * Math.PI) / 180
    const dx = x - car.x
    const dz = z - car.z
    const along = dx * Math.sin(turn) + dz * Math.cos(turn)
    const beside = dx * Math.cos(turn) - dz * Math.sin(turn)
    if (Math.abs(along) < PARKED_HALF_LENGTH && Math.abs(beside) < PARKED_HALF_WIDTH) return true
  }
  return false
}

export function atPost(all: readonly Spot[], x: number, z: number): boolean {
  for (const post of all)
    if (Math.abs(x - post.x) < POST_HALF_WIDTH && Math.abs(z - post.z) < POST_HALF_WIDTH)
      return true
  return false
}

/**
 * Whether a car between these two points would keep somebody in or out of their drive. Metres from
 * the middle of the junction, along the kerb on the learner's left after that turn.
 */
export const blocksDriveway = (took: Turn, from: number, to: number) =>
  data.driveways[took].some(([start = 0, end = 0]) => from < end && to > start)

/** What is at a point on the ground. Garden walls, parked cars, signs and poles are `blocked`. */
export function surfaceAt(x: number, z: number): Surface {
  if (inParkedCar(parkedCars, x, z) || atPost(posts, x, z)) return 'blocked'
  if (onRoad(x, z)) return 'road'
  return onRoad(x, z, pavementWidth) ? 'pavement' : 'blocked'
}
