import type { Box3, Vector3 } from 'three'

/** Distance from `from`, inside the box, to where a ray along `direction` leaves it. */
export function exitDistance(box: Box3, from: Vector3, direction: Vector3): number {
  let nearest = Infinity
  for (const axis of ['x', 'y', 'z'] as const) {
    if (direction[axis] === 0) continue
    const wall = direction[axis] > 0 ? box.max[axis] : box.min[axis]
    nearest = Math.min(nearest, (wall - from[axis]) / direction[axis])
  }
  return Math.max(nearest, 0)
}
