import type { PartId } from '@ds/contracts'
import { Group, type Object3D, Quaternion, Vector3 } from 'three'
import type { Car } from '../../../car/Car'

const turned = new Quaternion()

/**
 * A control that turns, with the axis taken from the part's own animation. Unlike the animation it
 * can go the other way, and further: a steering wheel, or a needle past 30 mph.
 */
export class Hinge {
  readonly node = new Group()
  private readonly rest = new Quaternion()
  private readonly axis = new Vector3(0, 0, 1)
  private readonly angle: number

  /** `original` is the node the animation turns. The car is left as it was. */
  constructor(car: Car, id: PartId, original: Object3D) {
    this.node.position.copy(original.position)
    this.node.scale.copy(original.scale)
    car.setPartway(id, 0)
    this.rest.copy(original.quaternion)
    this.node.quaternion.copy(this.rest)
    car.setPartway(id, 1)
    turned.copy(this.rest).invert().premultiply(original.quaternion)
    car.setPartway(id, 0)
    if (turned.w < 0) turned.set(-turned.x, -turned.y, -turned.z, -turned.w)
    this.angle = 2 * Math.acos(Math.min(1, turned.w))
    if (this.angle > 0) this.axis.set(turned.x, turned.y, turned.z).normalize()
  }

  /** `share` of the whole animation: 1 is its end, and more goes beyond it. */
  turn(share: number) {
    this.turnBy(share * this.angle)
  }

  turnBy(radians: number) {
    this.node.quaternion.copy(this.rest).premultiply(turned.setFromAxisAngle(this.axis, radians))
  }
}
