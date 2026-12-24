import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Finger } from './finger'
import { placeCar } from './placement'
import { problemFrom } from './state'

const car = new Box3(new Vector3(-0.9, 0, -2), new Vector3(0.9, 1.5, 2))
const viewer = new Vector3(0, 1.5, 0)
const spot = new Vector3(0, 0, -1.5)

describe('placeCar', () => {
  it('keeps a real-size car clear of the learner', () => {
    const { position, turn } = placeCar(viewer, spot, car, 'real')
    const inCar = viewer
      .clone()
      .sub(position)
      .applyAxisAngle(new Vector3(0, 1, 0), -turn)
    expect(car.containsPoint(inCar)).toBe(false)
    // The learner stands in front of the car, on the driver's side.
    expect(inCar.z).toBeGreaterThan(0)
    expect(inCar.x).toBeLessThan(0)
  })

  it('puts a table-top car right on the spot', () => {
    const { position, scale } = placeCar(viewer, spot, car, 'table')
    expect(position.distanceTo(spot)).toBe(0)
    expect(scale).toBeLessThan(0.2)
  })
})

describe('Finger', () => {
  it('reports a tap when it hardly moved', () => {
    const finger = new Finger()
    finger.press(100, 100)
    expect(finger.move(104, 98)).toBe(0)
    expect(finger.lift()).toEqual({ x: 104, y: 98 })
  })

  it('turns the car on a drag, and is no tap even when it comes back', () => {
    const finger = new Finger()
    finger.press(100, 100)
    finger.move(150, 100)
    expect(finger.move(170, 100)).toBe(20)
    finger.move(100, 100)
    expect(finger.lift()).toBeNull()
  })
})

describe('problemFrom', () => {
  it('tells a refused camera from a phone that cannot do it', () => {
    expect(problemFrom(new DOMException('', 'NotAllowedError'))).toBe('refused')
    expect(problemFrom(new DOMException('', 'NotSupportedError'))).toBe('unsupported')
    expect(problemFrom(new Error('?'))).toBe('failed')
  })
})
