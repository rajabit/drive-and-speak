import { type Box3, MathUtils, Vector3 } from 'three'
import { exitDistance } from '../car/bounds'
import { type ArSize, TABLE_SCALE } from './state'

/** Turned a little, so the learner sees the front and the driver's side at once. */
const QUARTER_VIEW = MathUtils.degToRad(35)
const FORWARD = new Vector3(0, 0, 1)
const UP = new Vector3(0, 1, 0)

const away = new Vector3()
const inCar = new Vector3()
const middle = new Vector3()

export type Placement = { position: Vector3; turn: number; scale: number }

/**
 * Where the car goes when the learner points at `spot`. A real-size car starts
 * there and stretches away from the learner: centred on the spot, it would be
 * around them.
 */
export function placeCar(
  viewer: Vector3,
  spot: Vector3,
  bounds: Box3,
  size: ArSize,
  into: Placement = { position: new Vector3(), turn: 0, scale: 1 },
): Placement {
  away.subVectors(spot, viewer).setY(0)
  if (away.lengthSq() < 1e-6) away.set(0, 0, -1)
  away.normalize()
  into.turn = Math.atan2(-away.x, -away.z) + QUARTER_VIEW
  into.scale = size === 'real' ? 1 : TABLE_SCALE
  into.position.copy(spot)
  if (size === 'real') {
    inCar.copy(FORWARD).applyAxisAngle(UP, -QUARTER_VIEW)
    into.position.addScaledVector(away, exitDistance(bounds, bounds.getCenter(middle), inCar))
  }
  return into
}
