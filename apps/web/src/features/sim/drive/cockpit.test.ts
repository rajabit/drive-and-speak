import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BoxGeometry, Euler, Matrix4, Mesh, Quaternion } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { Car } from '../../../car/Car'
import { Hinge } from './Hinge'
import { merge } from './merge'

describe('merging', () => {
  const box = new Mesh(new BoxGeometry(1, 1, 1))
  const far = { mesh: box, matrix: new Matrix4().makeTranslation(10, 0, 0) }
  const near = { mesh: box, matrix: new Matrix4() }

  it('puts the pieces where they were', () => {
    const merged = merge([near, far])
    merged.computeBoundingBox()
    expect(merged.boundingBox?.min.x).toBeCloseTo(-0.5)
    expect(merged.boundingBox?.max.x).toBeCloseTo(10.5)
    expect(merged.index?.count).toBe(2 * 36)
  })

  it('keeps what is seen and what touches it, and nothing else', () => {
    const seen = new Uint8Array(12)
    seen[0] = 1
    // The other half of the same side of the box.
    const merged = merge([near, far], [seen, new Uint8Array(12)])
    expect(merged.index?.count).toBe(6)
    expect(merged.getAttribute('position').count).toBe(4)
    expect(merged.getAttribute('uv').count).toBe(4)
  })
})

describe('Hinge', () => {
  let car: Car
  beforeAll(async () => {
    const file = readFileSync(join(import.meta.dirname, '../../../car/box-car.glb'))
    const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
    const gltf = await new GLTFLoader().parseAsync(bytes, '')
    car = new Car(gltf.scene, gltf.animations)
  })

  it('turns about the axis of the animation, both ways and past its end', () => {
    const [bonnet] = car.partObjects('bonnet')
    if (!bonnet) throw new Error('No bonnet')
    const hinge = new Hinge(car, 'bonnet', bonnet)
    expect(bonnet.quaternion.angleTo(new Quaternion())).toBeCloseTo(0)
    car.setPartway('bonnet', 1)
    hinge.turn(1)
    expect(hinge.node.quaternion.angleTo(bonnet.quaternion)).toBeCloseTo(0)
    const { x } = new Euler().setFromQuaternion(bonnet.quaternion)
    hinge.turn(-0.5)
    expect(new Euler().setFromQuaternion(hinge.node.quaternion).x).toBeCloseTo(-x / 2)
    hinge.turn(1.2)
    expect(new Euler().setFromQuaternion(hinge.node.quaternion).x).toBeCloseTo(x * 1.2)
  })
})
