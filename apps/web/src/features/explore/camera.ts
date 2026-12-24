import { type Box3, MathUtils, Vector3 } from 'three'

/** Part of the screen the car should fill: the rest is under the word card. */
export type Inset = { left: number; right: number; bottom: number }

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

const right = new Vector3()
const up = new Vector3()
const corner = new Vector3()

/**
 * How far a camera must be from `target`, on the side `towards` points to, for the
 * whole box to be in view. `tanX` and `tanY` are the tangents of half the view angles.
 */
export function fitDistance(
  box: Box3,
  target: Vector3,
  towards: Vector3,
  tanX: number,
  tanY: number,
): number {
  right.set(0, 1, 0).cross(towards).normalize()
  up.crossVectors(towards, right)
  let distance = 0
  for (let i = 0; i < 8; i++) {
    corner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .sub(target)
    const sideways = Math.abs(corner.dot(right)) / tanX
    const vertical = Math.abs(corner.dot(up)) / tanY
    distance = Math.max(distance, corner.dot(towards) + Math.max(sideways, vertical))
  }
  return distance
}

/** Vertical view angle that shows enough of the dashboard on a narrow phone too. */
export function seatFov(aspect: number): number {
  const acrossDegrees = 50
  const tanY = Math.tan(MathUtils.degToRad(acrossDegrees / 2)) / aspect
  return MathUtils.clamp(2 * MathUtils.radToDeg(Math.atan(tanY)), 55, 80)
}

/** Unit vector from the car towards a camera at this height angle, seeing the part from outside. */
export function sideOf(box: Box3, part: Vector3, target = new Vector3()): Vector3 {
  box.getCenter(target)
  const onTop = part.y > MathUtils.lerp(box.min.y, box.max.y, 0.9)
  // Dividing by the car's size makes a part in the middle of a door face sideways, not to a corner.
  const x = (part.x - target.x) / (box.max.x - box.min.x)
  const z = (part.z - target.z) / (box.max.z - box.min.z)
  const elevation = MathUtils.degToRad(onTop ? 40 : 15)
  const flat = Math.hypot(x, z)
  if (flat < 0.05) target.set(0, 0, 1)
  else target.set(x / flat, 0, z / flat)
  return target.multiplyScalar(Math.cos(elevation)).setY(Math.sin(elevation))
}
