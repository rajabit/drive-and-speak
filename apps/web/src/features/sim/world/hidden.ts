import { LAYOUT } from '../layout'
import { CENTRE, CROSSROADS, type Edge, type Place, ROUNDABOUT } from '../places'

/** A box on the ground, in metres of the section it belongs to. */
export type Area = { x: readonly [number, number]; z: readonly [number, number] }

const BETWEEN_THE_HOUSES = 6
/** So far down a road from its junction, one sees nothing of the road across but the junction. */
const ROUND_THE_CORNER = 32
/** The other places are further along that road, so they are gone from view sooner. */
const OTHER_PLACES = 20

/** From here a whole place is a few points in the haze between the last houses. */
const TOO_FAR = 340

/** The road that runs along X, through the end of the street and both crossroads. */
const JUNCTIONS_Z = LAYOUT.cross.centreZ
const ANY = [-Infinity, Infinity] as const
const EDGES: readonly Edge[] = ['west', 'east', 'north', 'south']

/** For the first part of a chunk's name: the places it can be seen from. */
type SeenFrom = Record<string, readonly Area[]>

const SIDE_ROAD: readonly Area[] = [
  { x: ANY, z: [JUNCTIONS_Z - ROUND_THE_CORNER, Infinity] },
  { x: [BETWEEN_THE_HOUSES, Infinity], z: ANY },
  { x: [-Infinity, -BETWEEN_THE_HOUSES], z: ANY },
]
/**
 * From the road across its end, one looks into the street only near the junction. Not for its last
 * stretch: that has the houses on this side of the road across.
 */
const FAR_DOWN: readonly Area[] = [{ x: [-20, 20], z: ANY }]
/**
 * The small things along each stretch are in the model twice: `near-` with every detail, and `far-`
 * light enough for a phone to draw a whole street of them. From anywhere, one of the two is seen.
 */
const NEAR_AND_FAR: SeenFrom = {
  'near-street-0': [{ x: [-20, 20], z: [-Infinity, 48] }],
  'far-street-0': [{ x: [-20, 20], z: [48, Infinity] }],
  'near-street-1': [{ x: [-20, 20], z: [-72, 94] }],
  'far-street-1': [
    { x: [-20, 20], z: [-Infinity, -72] },
    { x: [-20, 20], z: [94, Infinity] },
  ],
  'near-street-2': [{ x: [-20, 20], z: [-26, 150] }],
  'far-street-2': [
    { x: [-20, 20], z: [-Infinity, -26] },
    { x: [-20, 20], z: [150, Infinity] },
  ],
  'near-street-3': [{ x: [-90, 90], z: [30, Infinity] }],
  'far-street-3': [
    { x: ANY, z: [-Infinity, 30] },
    { x: [-Infinity, -90], z: ANY },
    { x: [90, Infinity], z: ANY },
  ],
  'near-cross-middle': [{ x: [-90, 90], z: [87, Infinity] }],
  'far-cross-middle': [
    { x: ANY, z: [-Infinity, 87] },
    { x: [-Infinity, -90], z: ANY },
    { x: [90, Infinity], z: ANY },
  ],
  'near-cross-left': [
    { x: [-30, 170], z: [JUNCTIONS_Z - ROUND_THE_CORNER, Infinity] },
    { x: [BETWEEN_THE_HOUSES, 170], z: ANY },
  ],
  'far-cross-left': [
    { x: [-Infinity, -30], z: ANY },
    { x: [170, Infinity], z: ANY },
  ],
  'near-cross-right': [
    { x: [-170, 30], z: [JUNCTIONS_Z - ROUND_THE_CORNER, Infinity] },
    { x: [-170, -BETWEEN_THE_HOUSES], z: ANY },
  ],
  'far-cross-right': [
    { x: [30, Infinity], z: ANY },
    { x: [-Infinity, -170], z: ANY },
  ],
}

const SEEN_FROM: Record<Place['section'], SeenFrom> = {
  street: {
    'cross-left': SIDE_ROAD,
    'cross-right': SIDE_ROAD,
    'street-0': FAR_DOWN,
    'street-1': FAR_DOWN,
    'street-2': FAR_DOWN,
    ...NEAR_AND_FAR,
  },
  crossroads: CROSSROADS.seenFrom as unknown as SeenFrom,
  roundabout: ROUNDABOUT.seenFrom as unknown as SeenFrom,
  centre: CENTRE.seenFrom as unknown as SeenFrom,
}

/** The street is on the other roads only with its junction. */
const roadZ = ({ section, z }: Place) => (section === 'street' ? JUNCTIONS_Z : z)

/** Whether a point is in a place. */
export const isIn = ({ section, x, z }: Place, atX: number, atZ: number) =>
  section === 'street'
    ? Math.abs(atX) <= LAYOUT.cross.reachX
    : Math.abs(atX - x) <= CROSSROADS.reach && Math.abs(atZ - z) <= CROSSROADS.reach

/**
 * Houses hide every place but the one we are in, `here`, and those along a road of it that we look
 * down.
 */
export function isPlaceSeen(place: Place, here: Place, x: number, z: number): boolean {
  if (place === here) return true
  if (roadZ(place) === roadZ(here) && Math.abs(z - roadZ(here)) <= OTHER_PLACES)
    return Math.abs(x - place.x) < TOO_FAR
  if (place.x === here.x && Math.abs(x - here.x) <= OTHER_PLACES)
    return Math.abs(z - place.z) < TOO_FAR
  return false
}

/**
 * Whether a chunk has no business here: the houses or the fence across an edge where the road goes
 * on, or a road that would lead to an edge where it does not.
 */
export const isInTheWay = ({ open }: Place, chunk: string) =>
  EDGES.some((edge) => chunk.startsWith(open.includes(edge) ? `end-${edge}` : `arm-${edge}`))

/** Where a chunk can be seen from; null is everywhere. */
export function areasFor({ section }: Place, chunk: string): readonly Area[] | null {
  // One piece of it is the ground under the whole section
  if (chunk.endsWith('__grass')) return null
  const lists = Object.entries(SEEN_FROM[section]).filter(([start]) => chunk.startsWith(start))
  return lists.length ? lists.flatMap(([, areas]) => areas) : null
}

/** Whether a point in the world is in one of these areas of a place. */
export function isInside(areas: readonly Area[], place: Place, x: number, z: number): boolean {
  const across = x - place.x
  const along = z - place.z
  // Areas side by side do not share their edge, or both would count there
  for (const area of areas)
    if (across >= area.x[0] && across < area.x[1] && along >= area.z[0] && along < area.z[1])
      return true
  return false
}
