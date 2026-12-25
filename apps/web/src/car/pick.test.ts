import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PartId } from '@ds/contracts'
import { Box3, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { Car } from './Car'
import { distanceIfReached, FINGER_PIXELS, needsHelp, pickPart } from './pick'

const view = { width: 375, height: 812 }
let car: Car
beforeAll(async () => {
  const { buffer, byteOffset, byteLength } = readFileSync(join(import.meta.dirname, 'box-car.glb'))
  const file = buffer.slice(byteOffset, byteOffset + byteLength)
  const gltf = await new GLTFLoader().parseAsync(file, '')
  car = new Car(gltf.scene, gltf.animations)
  car.scene.updateMatrixWorld(true)
})

function cameraAt(position: Vector3, lookAt: Vector3, fov: number) {
  const camera = new PerspectiveCamera(fov, view.width / view.height, 0.05, 100)
  camera.position.copy(position)
  camera.lookAt(lookAt)
  camera.updateMatrixWorld()
  return camera
}
const middleOf = (id: PartId) => {
  const [node] = car.partObjects(id)
  if (!node) throw new Error(`No ${id}`)
  return new Box3().setFromObject(node).getCenter(new Vector3())
}
/** A tap that misses the middle of a part by some pixels. */
function tapNear(camera: PerspectiveCamera, id: PartId, x: number, y: number) {
  const { x: ndcX, y: ndcY } = middleOf(id).project(camera)
  return new Vector2(ndcX + (2 * x) / view.width, ndcY - (2 * y) / view.height)
}

describe('distanceIfReached', () => {
  const rect = { left: 100, right: 104, top: 50, bottom: 150 }
  it('widens a thin target but leaves its long side alone', () => {
    expect(distanceIfReached(rect, 120, 100, 44)).toBe(18)
    expect(distanceIfReached(rect, 126, 100, 44)).toBeNull()
    expect(distanceIfReached(rect, 102, 155, 44)).toBeNull()
  })
})

describe('needsHelp', () => {
  const rect = (width: number, height: number) => ({
    left: 0,
    right: width,
    top: 0,
    bottom: height,
  })
  it('is for small and thin parts only', () => {
    expect(needsHelp(rect(12, 12), 44)).toBe(true)
    expect(needsHelp(rect(100, 4), 44)).toBe(true)
    // The dipstick on a phone.
    expect(needsHelp(rect(16, 64), 44)).toBe(true)
    expect(needsHelp(rect(60, 50), 44)).toBe(false)
    expect(needsHelp(rect(300, 4), 44)).toBe(false)
  })
})

describe('pickPart', () => {
  it('finds a small switch when the finger lands beside it on the dashboard', () => {
    const camera = cameraAt(car.anchor('driver-eye'), middleOf('hazard-light-switch'), 80)
    const beside = tapNear(camera, 'hazard-light-switch', 0, -20)
    expect(pickPart(car, camera, beside, view, 1)).toBe('dashboard')
    expect(pickPart(car, camera, beside, view)).toBe('hazard-light-switch')
  })

  it('never gives a tap on the part asked for to a small part beside it', () => {
    const camera = cameraAt(car.anchor('driver-eye'), middleOf('hazard-light-switch'), 80)
    const beside = tapNear(camera, 'hazard-light-switch', 0, -20)
    const pick = (wanted: PartId[]) => pickPart(car, camera, beside, view, FINGER_PIXELS, wanted)
    expect(pick([])).toBe('hazard-light-switch')
    expect(pick(['dashboard'])).toBe('dashboard')
  })

  it('gives a finger that covers two switches the one the question asked for', () => {
    const camera = cameraAt(car.anchor('driver-eye'), middleOf('hazard-light-switch'), 80)
    const beside = tapNear(camera, 'hazard-light-switch', 0, -20)
    const pick = (wanted: PartId[]) => pickPart(car, camera, beside, view, 200, wanted)
    const usual = pick([])
    const other = [...car.eachPart()]
      .map(([id]) => id)
      .find((id) => id !== usual && pick([id]) === id)
    expect(other).toBeDefined()
    // Asking for something out of reach changes nothing.
    expect(pick(['boot'])).toBe(usual)
  })

  it('finds the door handle from outside, and the door further away from it', () => {
    const camera = cameraAt(new Vector3(-7, 1, 0), new Vector3(0, 0.8, 0), 40)
    expect(pickPart(car, camera, tapNear(camera, 'door-handle', 6, 10), view)).toBe('door-handle')
    expect(pickPart(car, camera, tapNear(camera, 'door', 0, 20), view)).toBe('door')
  })

  it('keeps the bonnet when its middle is tapped, though the wipers are just behind it', () => {
    const camera = cameraAt(new Vector3(-9.3, 3.5, 10.5), new Vector3(0, 0.75, 0), 40)
    expect(pickPart(car, camera, tapNear(camera, 'bonnet', 0, 0), view)).toBe('bonnet')
  })

  it('finds a headlight behind its lamp', () => {
    const camera = cameraAt(new Vector3(-9.3, 3.5, 10.5), new Vector3(0, 0.75, 0), 40)
    const [left, right] = car.partObjects('headlight')
    for (const node of [left, right]) {
      if (!node) throw new Error('No headlight')
      const { x, y } = new Box3().setFromObject(node).getCenter(new Vector3()).project(camera)
      expect(pickPart(car, camera, new Vector2(x, y), view)).toBe('headlight')
    }
  })

  it('does not reach through the car to a part on the other side', () => {
    // Straight behind the bonnet, hidden by it.
    const camera = cameraAt(new Vector3(0, 6, 1.42), middleOf('engine-oil'), 40)
    expect(pickPart(car, camera, tapNear(camera, 'engine-oil', 0, 0), view)).toBe('bonnet')
  })
})
