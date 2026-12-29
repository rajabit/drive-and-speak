import data from './crossroads.json'
import { atPost, inParkedCar, LAYOUT, type Surface, surfaceAt as streetAt } from './layout'

/**
 * A crossroads with traffic lights, in metres from its own middle: roads along X and along Z.
 * Blender (`assets-src/street`) reads the same file.
 *
 * Each of `signals` is a pole with two heads back to back. `axis` is the road it speaks to: one
 * head for each way along it, so a driver sees one pole just past the stop line on the left, and
 * one across the junction on the right.
 */
export const CROSSROADS = data

export type Section = 'street' | 'crossroads'
export type Edge = 'west' | 'east' | 'north' | 'south'
export type Place = {
  section: Section
  /** Where the section's own origin is in the world. */
  x: number
  z: number
  /** Edges that lead on to another place. The others are closed by houses. */
  open: readonly Edge[]
}

const { cross } = LAYOUT
const APART = cross.reachX + data.reach

/**
 * The world: sections side by side, moved but never turned, so the sun baked into each one agrees.
 * East is +X, on the learner's left at the start; north is +Z. The same crossroads stands at both
 * ends of the first road, so every learner comes to it.
 */
export const PLACES: readonly Place[] = [
  { section: 'street', x: 0, z: 0, open: ['west', 'east'] },
  { section: 'crossroads', x: APART, z: cross.centreZ, open: ['west'] },
  { section: 'crossroads', x: -APART, z: cross.centreZ, open: ['east'] },
]

const signals: readonly { x: number; z: number }[] = data.signals
const posts: readonly { x: number; z: number }[] = data.posts
const parkedCars: readonly { x: number; z: number; heading: number }[] = data.parkedCars

function onRoads(x: number, z: number, wider = 0): boolean {
  const across = Math.abs(x)
  const along = Math.abs(z)
  const half = data.halfWidth + wider
  if (along <= half) return across <= data.reach
  if (across <= half) return along <= data.reach
  const dx = data.halfWidth + data.cornerRadius - across
  const dz = data.halfWidth + data.cornerRadius - along
  return dx > 0 && dz > 0 && Math.hypot(dx, dz) >= data.cornerRadius - wider
}

function crossroadsAt(x: number, z: number): Surface {
  if (inParkedCar(parkedCars, x, z) || atPost(signals, x, z) || atPost(posts, x, z))
    return 'blocked'
  if (onRoads(x, z)) return 'road'
  return onRoads(x, z, data.pavementWidth) ? 'pavement' : 'blocked'
}

/** The crossroads at this end of the first road. */
export const crossroadsOn = (side: 'west' | 'east'): Place =>
  PLACES[side === 'east' ? 1 : 2] as Place

/** What is at a point anywhere in the world. */
export function surfaceAt(x: number, z: number): Surface {
  if (Math.abs(x) <= cross.reachX) return streetAt(x, z)
  const { x: middle, z: centre } = crossroadsOn(x > 0 ? 'east' : 'west')
  return crossroadsAt(x - middle, z - centre)
}
