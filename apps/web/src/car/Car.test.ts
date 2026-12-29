import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Box3, Mesh, MeshStandardMaterial, Quaternion } from 'three'
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Car, partOf } from './Car'

const boxCar = join(import.meta.dirname, 'box-car.glb')
const CLOSED = new Quaternion()

let gltf: GLTF
let car: Car
beforeAll(async () => {
  const { buffer, byteOffset, byteLength } = readFileSync(boxCar)
  gltf = await new GLTFLoader().parseAsync(buffer.slice(byteOffset, byteOffset + byteLength), '')
})
beforeEach(() => {
  car = new Car(gltf.scene, gltf.animations)
})

const run = (seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) car.update(1 / 60)
}
const bonnetTurn = () => car.partObjects('bonnet')[0]?.quaternion.angleTo(CLOSED) ?? 0

describe('Car', () => {
  it('opens the bonnet, keeps it open, and closes it again', () => {
    car.use('bonnet')
    run(2)
    expect(bonnetTurn()).toBeGreaterThan(0.5)
    car.use('bonnet')
    run(2)
    expect(bonnetTurn()).toBeCloseTo(0)
  })

  it('still works after React runs its clean-up and mounts it again', () => {
    car.dispose()
    car.use('bonnet')
    run(2)
    expect(bonnetTurn()).toBeGreaterThan(0.5)
  })

  it('turns round halfway when closed while still opening', () => {
    car.use('bonnet')
    run(0.2)
    const halfway = bonnetTurn()
    car.use('bonnet')
    car.update(1 / 60)
    expect(bonnetTurn()).toBeLessThan(halfway)
    expect(bonnetTurn()).toBeGreaterThan(halfway / 2)
  })

  it('knows how high the bonnet reaches, without leaving it open', () => {
    const [bonnet] = car.partObjects('bonnet')
    if (!bonnet) throw new Error('No bonnet')
    expect(bonnetTurn()).toBeCloseTo(0)
    const closedTop = new Box3().setFromObject(bonnet).max.y
    expect(car.sweepOf(bonnet).max.y).toBeGreaterThan(closedTop + 0.3)
  })

  it('holds the bonnet partway, and shuts it again', () => {
    car.setPartway('bonnet', 1)
    const open = bonnetTurn()
    expect(open).toBeGreaterThan(0.5)
    car.setPartway('bonnet', 0.5)
    run(1)
    expect(bonnetTurn()).toBeGreaterThan(0.1)
    expect(bonnetTurn()).toBeLessThan(open)
    car.setPartway('bonnet', 0)
    expect(bonnetTurn()).toBeCloseTo(0)
  })

  it('works the wipers with their stalk', () => {
    vi.useFakeTimers()
    car.use('wiper-stalk')
    expect(car.isOpen('windscreen-wiper')).toBe(true)
    vi.advanceTimersByTime(5000)
    expect(car.isOpen('windscreen-wiper')).toBe(false)
    vi.useRealTimers()
  })

  it('lets go of the brake pedal by itself, and its lamps go off', () => {
    vi.useFakeTimers()
    const lamp = () => {
      let glow = 0
      car.scene.traverse((node) => {
        if (node.name.startsWith('light__brake') && node instanceof Mesh)
          glow = (node.material as MeshStandardMaterial).emissiveIntensity
      })
      return glow
    }
    car.use('brake-pedal')
    expect(car.isOpen('brake-pedal')).toBe(true)
    expect(lamp()).toBeGreaterThan(0)
    vi.advanceTimersByTime(2000)
    expect(car.isOpen('brake-pedal')).toBe(false)
    expect(lamp()).toBe(0)
    vi.useRealTimers()
  })

  it('finds the part a tapped mesh belongs to', () => {
    const door = car.partObjects('door')[0]
    expect(door && partOf(door)).toBe('door')
    expect(partOf(car.scene)).toBeNull()
  })

  it('gives back the original material after a highlight', () => {
    const mesh = car.partObjects('horn')[0] as Mesh
    const original = mesh.material
    car.highlight(['horn'])
    expect(mesh).toBeInstanceOf(Mesh)
    expect(mesh.material).toBeInstanceOf(MeshStandardMaterial)
    expect(mesh.material).not.toBe(original)
    car.highlight([])
    expect(mesh.material).toBe(original)
  })
})
