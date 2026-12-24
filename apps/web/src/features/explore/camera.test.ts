import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { exitDistance } from '../../car/bounds'
import { fitDistance, seatFov, sideOf } from './camera'

const car = new Box3(new Vector3(-0.9, 0, -2), new Vector3(0.9, 1.5, 2))
const middle = car.getCenter(new Vector3())

describe('exitDistance', () => {
  it('is half the length ahead and half the width sideways', () => {
    expect(exitDistance(car, middle, new Vector3(0, 0, 1))).toBeCloseTo(2)
    expect(exitDistance(car, middle, new Vector3(-1, 0, 0))).toBeCloseTo(0.9)
  })

  it('counts from a point that is not in the middle', () => {
    expect(exitDistance(car, new Vector3(0.5, 0.5, 0), new Vector3(1, 0, 0))).toBeCloseTo(0.4)
  })
})

describe('fitDistance', () => {
  it('puts the nearest corners exactly on the edge of the view', () => {
    // From the side: 2 m to each end, at 0.9 m in front of the middle.
    const distance = fitDistance(car, middle, new Vector3(1, 0, 0), 0.5, 10)
    expect(distance).toBeCloseTo(2 / 0.5 + 0.9)
  })

  it('stands further back on a narrow screen', () => {
    const towards = new Vector3(1, 0.4, 1).normalize()
    const wide = fitDistance(car, middle, towards, 0.7, 0.4)
    expect(fitDistance(car, middle, towards, 0.2, 0.4)).toBeGreaterThan(wide)
  })
})

describe('seatFov', () => {
  it('opens up on a phone held upright, within limits', () => {
    expect(seatFov(16 / 9)).toBe(55)
    expect(seatFov(375 / 812)).toBe(80)
  })
})

describe('sideOf', () => {
  it('looks at a part from the side of the car it is on', () => {
    expect(sideOf(car, new Vector3(-0.88, 0.8, 0.1)).x).toBeLessThan(-0.9)
    expect(sideOf(car, new Vector3(0, 0.5, -2)).z).toBeLessThan(-0.9)
  })

  it('looks down on the roof', () => {
    expect(sideOf(car, new Vector3(0, 1.45, 0)).y).toBeGreaterThan(0.6)
  })
})
