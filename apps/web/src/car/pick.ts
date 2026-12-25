import type { PartId } from '@ds/contracts'
import { Box3, type Camera, Mesh, type Object3D, Raycaster, type Vector2, Vector3 } from 'three'
import { type Car, partOf } from './Car'

/** Smallest comfortable target for a finger, and for a mouse pointer. */
export const FINGER_PIXELS = 44
export const MOUSE_PIXELS = 16

type Rect = { left: number; right: number; top: number; bottom: number }
type Target = { id: PartId; rect: Rect; box: Box3 }

const size = (rect: Rect) => Math.max(rect.right - rect.left, rect.bottom - rect.top)

/** Too small to hit, or too thin, such as a wiper. Anything larger is tapped directly. */
export function needsHelp(rect: Rect, reach: number) {
  const thin = Math.min(rect.right - rect.left, rect.bottom - rect.top) < reach / 2
  return size(rect) < reach || (thin && size(rect) < reach * 3)
}

/**
 * How far a tap is from the middle of a target once the target is made at least
 * `reach` wide and high, or null when the tap misses it.
 */
export function distanceIfReached(rect: Rect, x: number, y: number, reach: number): number | null {
  const middleX = (rect.left + rect.right) / 2
  const middleY = (rect.top + rect.bottom) / 2
  const halfWidth = Math.max(rect.right - rect.left, reach) / 2
  const halfHeight = Math.max(rect.bottom - rect.top, reach) / 2
  const dx = Math.abs(x - middleX)
  const dy = Math.abs(y - middleY)
  return dx <= halfWidth && dy <= halfHeight ? Math.hypot(dx, dy) : null
}

const raycaster = new Raycaster()
const box = new Box3()
const corner = new Vector3()
const eye = new Vector3()
const towards = new Vector3()

/** Glass that is not a part itself, such as the cover over the dials, does not stop a finger. */
function isSeeThrough(object: Object3D) {
  if (!(object instanceof Mesh)) return true
  return [object.material].flat().every((material) => material.transparent)
}

function firstHit(car: Car) {
  return raycaster
    .intersectObject(car.scene, true)
    .find(({ object }) => partOf(object) || !(car.isLamp(object) || isSeeThrough(object)))
}

function screenRect(object: Object3D, camera: Camera, width: number, height: number): Rect | null {
  box.setFromObject(object)
  if (box.isEmpty()) return null
  const rect = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (let i = 0; i < 8; i++) {
    corner.set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    )
    corner.project(camera)
    // Behind the camera or cut by it: too close to be a small target.
    if (corner.z > 1) return null
    const x = ((corner.x + 1) / 2) * width
    const y = ((1 - corner.y) / 2) * height
    rect.left = Math.min(rect.left, x)
    rect.right = Math.max(rect.right, x)
    rect.top = Math.min(rect.top, y)
    rect.bottom = Math.max(rect.bottom, y)
  }
  return rect
}

const extent = new Vector3()
const sample = new Vector3()

/**
 * Nothing solid stands between the camera and the middle of the target, or one of its ends:
 * only the top of the dipstick shows above the edge of the engine bay.
 */
function isInSight({ id, box }: Target, car: Car) {
  eye.copy(raycaster.ray.origin)
  box.getSize(extent)
  const longest = Math.max(extent.x, extent.y, extent.z)
  const axis = longest === extent.y ? 'y' : longest === extent.x ? 'x' : 'z'
  return [0, 0.4, -0.4].some((along) => {
    box.getCenter(sample)
    sample[axis] += along * longest
    towards.subVectors(sample, eye)
    const distance = towards.length()
    raycaster.set(eye, towards.normalize())
    const hit = firstHit(car)
    return !hit || partOf(hit.object) === id || hit.distance > distance
  })
}

/**
 * The part meant by a tap at `point` (-1 to 1 across the view). What lies exactly
 * under the finger wins if it is small itself, or if the finger is on its middle.
 * Otherwise a small part close by wins, because nobody hits a 5 cm switch exactly.
 * One of the `wanted` parts always wins, under the finger or close by: parts sit so close
 * together on a phone that a finger covers two or three, and nobody should fail by that.
 */
export function pickPart(
  car: Car,
  camera: Camera,
  point: Vector2,
  view: { width: number; height: number },
  reach = FINGER_PIXELS,
  wanted: readonly PartId[] = [],
): PartId | null {
  raycaster.setFromCamera(point, camera)
  const hit = firstHit(car)
  const x = ((point.x + 1) / 2) * view.width
  const y = ((1 - point.y) / 2) * view.height

  const under = hit ? partOf(hit.object) : null
  if (under && wanted.includes(under)) return under
  let fromMiddle = Infinity
  if (hit && under) {
    const node = car.partObjects(under).find((part) => isWithin(hit.object, part))
    const rect = node && screenRect(node, camera, view.width, view.height)
    if (rect && size(rect) < reach * 2) return under
    fromMiddle = (rect && distanceIfReached(rect, x, y, reach)) ?? Infinity
  }

  const near: (Target & { distance: number })[] = []
  for (const [id, node] of car.eachPart()) {
    const rect = screenRect(node, camera, view.width, view.height)
    if (!rect || !needsHelp(rect, reach)) continue
    const distance = distanceIfReached(rect, x, y, reach)
    if (distance === null || distance > fromMiddle) continue
    near.push({ id, rect, distance, box: box.clone() })
  }
  near.sort((a, b) => a.distance - b.distance)
  const seen = near.filter((target) => isInSight(target, car))
  return (seen.find(({ id }) => wanted.includes(id)) ?? seen[0])?.id ?? under
}

function isWithin(object: Object3D | null, ancestor: Object3D) {
  for (let node = object; node; node = node.parent) if (node === ancestor) return true
  return false
}
