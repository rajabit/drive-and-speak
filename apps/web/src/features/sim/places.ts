import centre from './centre.json'
import data from './crossroads.json'
import {
  atPost,
  cornerInside,
  inParkedCar,
  LAYOUT,
  type Outline,
  type Surface,
  surfaceAt as streetAt,
} from './layout'
import round from './roundabout.json'

/**
 * A crossroads with traffic lights, in metres from its own middle: roads along X and along Z.
 * Blender (`assets-src/street`) reads the same file.
 *
 * Each of `signals` is a pole with two heads back to back. `axis` is the road it speaks to: one
 * head for each way along it, so a driver sees one pole just past the stop line on the left, and
 * one across the junction on the right.
 */
export const CROSSROADS = data

/**
 * A roundabout with four roads, in metres from its own middle. Blender reads the same file. Its
 * kerbs are the outer circle, the kerbs of the four roads, and between them curves of
 * `cornerRadius` that touch both. The edge of the island, `rimWidth` wide, can be driven over.
 */
export const ROUNDABOUT = round

/**
 * A test centre with a car park, in metres from its own middle. Blender reads the same file. Two
 * lanes cross in the middle, in an open square. On both sides of each of the four stretches of lane
 * is a row of parking bays, `from` so many metres out. A road comes in at each gate; a gate that is
 * not open is closed by a fence, and has no road behind it.
 */
export const CENTRE = centre

export type Section = 'street' | 'crossroads' | 'roundabout' | 'centre'
export type Edge = 'west' | 'east' | 'north' | 'south'
export type Place = {
  section: Section
  /** Where the section's own origin is in the world. */
  x: number
  z: number
  /** Edges that lead on to another place. The others are closed, by houses or by a fence. */
  open: readonly Edge[]
}

const ALL: readonly Edge[] = ['west', 'east', 'north', 'south']
const { cross } = LAYOUT
const FIRST = cross.reachX + data.reach
const APART = data.reach + round.reach
const Z = cross.centreZ

/** One end of the first road: the crossroads, and a roundabout whichever way one leaves it. */
const end = (side: 1 | -1): Place[] => [
  { section: 'crossroads', x: side * FIRST, z: Z, open: ALL },
  { section: 'roundabout', x: side * (FIRST + APART), z: Z, open: [side === 1 ? 'west' : 'east'] },
  { section: 'roundabout', x: side * FIRST, z: Z + APART, open: ['south'] },
  { section: 'roundabout', x: side * FIRST, z: Z - APART, open: ['north'] },
]

/**
 * The world at the start: sections side by side, moved but never turned, so the sun baked into each one agrees.
 * East is +X, on the learner's left at the start; north is +Z. The same sections stand at both ends
 * of the first road, so every learner comes to them. More of it appears on the way: see `placesFrom`.
 */
export const PLACES: readonly Place[] = [
  { section: 'street', x: 0, z: 0, open: ['west', 'east'] },
  ...end(1),
  ...end(-1),
]

/** The four ways on from a place, and the edge by which one comes into the next. */
const BEYOND = [
  { edge: 'east', x: 1, z: 0, into: 'west' },
  { edge: 'west', x: -1, z: 0, into: 'east' },
  { edge: 'north', x: 0, z: 1, into: 'south' },
  { edge: 'south', x: 0, z: -1, into: 'north' },
] as const

/** The world for somebody on the way to this roundabout, or past it. */
function worldFrom(round: Place): readonly Place[] {
  const centres = BEYOND.filter(({ edge }) => !round.open.includes(edge)).map(
    ({ x, z, into }): Place => ({
      section: 'centre',
      x: round.x + x * APART,
      z: round.z + z * APART,
      open: [into],
    }),
  )
  // Round a corner from the first road, a test centre stands where the street was: nobody can see
  // both. Straight on, the street is still there in the mirror, but the other two roundabouts are
  // round corners.
  const others = PLACES.filter(({ section, x, z }) =>
    round.z === Z ? z === Z || section === 'street' : section !== 'street' && x * round.x > 0,
  )
  return [...others.map((place) => (place === round ? { ...round, open: ALL } : place)), ...centres]
}

const WORLDS = new Map(
  PLACES.filter(({ section }) => section === 'roundabout').map((round) => [
    round,
    worldFrom(round),
  ]),
)

/**
 * The places there are. `round` is the roundabout the learner is going to or has passed: a test
 * centre stands beyond each of its other three roads, so every learner comes to one. Always the
 * same list for the same roundabout.
 */
export const placesFrom = (round: Place | null): readonly Place[] =>
  (round && WORLDS.get(round)) || PLACES

type Spot = { x: number; z: number }
type Car = Spot & { heading: number }
type Things = { posts: readonly Spot[]; parkedCars: readonly Car[] }

const crossroads: Things = { posts: [...data.posts, ...data.signals], parkedCars: data.parkedCars }
const roundabout: Things = round
const carPark: Things = centre
const THINGS: Record<Section, Things> = { street: LAYOUT, crossroads, roundabout, centre: carPark }

function onCrossroads(x: number, z: number, wider: number): boolean {
  const across = Math.abs(x)
  const along = Math.abs(z)
  const half = data.halfWidth + wider
  if (along <= half) return across <= data.reach
  if (across <= half) return along <= data.reach
  const dx = data.halfWidth + data.cornerRadius - across
  const dz = data.halfWidth + data.cornerRadius - along
  return dx > 0 && dz > 0 && Math.hypot(dx, dz) >= data.cornerRadius - wider
}

/** The middle of the curve between a road and the circle: so far beside the road, and so far along it. */
const CORNER_ACROSS = round.halfWidth + round.cornerRadius
const CORNER_ALONG = Math.sqrt((round.outerRadius + round.cornerRadius) ** 2 - CORNER_ACROSS ** 2)

/** The island is left out here. */
function onRoundabout(x: number, z: number, wider: number): boolean {
  const across = Math.min(Math.abs(x), Math.abs(z))
  const along = Math.max(Math.abs(x), Math.abs(z))
  if (across <= round.halfWidth + wider) return along <= round.reach
  if (Math.hypot(across, along) <= round.outerRadius + wider) return true
  return (
    along < CORNER_ALONG &&
    across * CORNER_ALONG < along * CORNER_ACROSS &&
    Math.hypot(CORNER_ACROSS - across, CORNER_ALONG - along) >= round.cornerRadius - wider
  )
}

function crossroadsAt(x: number, z: number): Surface {
  if (onCrossroads(x, z, 0)) return 'road'
  return onCrossroads(x, z, data.pavementWidth) ? 'pavement' : 'blocked'
}

function roundaboutAt(x: number, z: number): Surface {
  const out = Math.hypot(x, z)
  if (out < round.islandRadius)
    return out < round.islandRadius - round.rimWidth ? 'blocked' : 'pavement'
  if (onRoundabout(x, z, 0)) return 'road'
  return onRoundabout(x, z, round.pavementWidth) ? 'pavement' : 'blocked'
}

const BAYS_TO = centre.bays.from + centre.bays.count * centre.bays.width
const BAYS_BACK = centre.halfWidth + centre.bays.length
/** Behind and beside the bays, before the fence. */
const KERB = 1

function centreAt({ open }: Place, x: number, z: number): Surface {
  const across = Math.min(Math.abs(x), Math.abs(z))
  const along = Math.max(Math.abs(x), Math.abs(z))
  if (along > centre.gate) {
    const edge = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : z > 0 ? 'north' : 'south'
    if (!open.includes(edge) || along > centre.reach) return 'blocked'
    if (across <= centre.halfWidth) return 'road'
    return across <= centre.halfWidth + centre.pavementWidth ? 'pavement' : 'blocked'
  }
  if (across <= centre.halfWidth || along <= centre.square) return 'road'
  if (across <= BAYS_BACK && along >= centre.bays.from && along <= BAYS_TO) return 'road'
  return across <= BAYS_BACK + KERB && along <= BAYS_TO + KERB ? 'pavement' : 'blocked'
}

/** The crossroads at this end of the first road. */
export const crossroadsOn = (side: 'west' | 'east'): Place =>
  PLACES[side === 'east' ? 1 : 5] as Place

/** What is at a point anywhere in the world. `round`: see `placesFrom`. */
export function surfaceAt(x: number, z: number, round: Place | null = null): Surface {
  for (const place of placesFrom(round)) {
    const { section } = place
    const dx = x - place.x
    const dz = z - place.z
    if (section === 'street') {
      if (Math.abs(x) <= cross.reachX) return streetAt(x, z)
      continue
    }
    // All sections but the street reach equally far
    if (Math.abs(dx) > data.reach || Math.abs(dz) > data.reach) continue
    const { posts, parkedCars } = THINGS[section]
    if (inParkedCar(parkedCars, dx, dz) || atPost(posts, dx, dz)) return 'blocked'
    if (section === 'crossroads') return crossroadsAt(dx, dz)
    return section === 'roundabout' ? roundaboutAt(dx, dz) : centreAt(place, dx, dz)
  }
  return 'blocked'
}

/** The street is the largest section; nothing further off than this can touch the car. */
const NEAR = Math.max(cross.reachX, cross.centreZ) + 10

/**
 * Whether a corner of a parked car or a post is inside the car's outline. A corner is so sharp that
 * looking at points of the outline alone misses it, and then holds the car for ever.
 */
export function isCornerIn(car: Outline, round: Place | null): boolean {
  for (const { section, x, z } of placesFrom(round))
    if (
      Math.abs(car.x - x) < NEAR &&
      Math.abs(car.z - z) < NEAR &&
      cornerInside(car, THINGS[section], x, z)
    )
      return true
  return false
}
