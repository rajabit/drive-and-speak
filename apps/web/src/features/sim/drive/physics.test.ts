import { describe, expect, it } from 'vitest'
import { surfaceAt } from '../layout'
import { type CarState, carAtStart, type Input, MPH, STEP, step, touches } from './physics'

const NOTHING: Input = { go: 0, brake: 0, steer: 0 }
const run = (car: CarState, seconds: number, input: Partial<Input>) => {
  for (let t = 0; t < seconds; t += STEP) step(car, { ...NOTHING, ...input })
}
const mph = (car: CarState) => car.speed / MPH

describe('the car on the road', () => {
  it('reaches 30 mph in about 6 seconds', () => {
    const car = carAtStart()
    let seconds = 0
    for (; mph(car) < 30; seconds += STEP) step(car, { ...NOTHING, go: 1 })
    expect(seconds).toBeGreaterThan(5.5)
    expect(seconds).toBeLessThan(7)
  })

  it('stands still until told to go, and slows down by itself', () => {
    const car = carAtStart()
    run(car, 2, {})
    expect(car.z).toBe(0)
    run(car, 3, { go: 1 })
    const fast = car.speed
    run(car, 2, {})
    expect(car.speed).toBeLessThan(fast - 1.5)
    expect(car.speed).toBeGreaterThan(0)
  })

  it('stops from 20 mph within two car lengths', () => {
    const car = carAtStart()
    while (mph(car) < 20) step(car, { ...NOTHING, go: 1 })
    const from = car.z
    while (car.speed > 0) step(car, { ...NOTHING, brake: 1 })
    expect(car.z - from).toBeLessThan(9)
  })

  it('goes backwards only when the brake is held after stopping, then forwards again', () => {
    const car = carAtStart()
    run(car, 0.5, { brake: 1 })
    expect(car.speed).toBe(0)
    run(car, 2.5, { brake: 1 })
    expect(car.speed).toBeLessThan(-0.8)
    expect(car.speed).toBeGreaterThan(-2.1)
    run(car, 2, { go: 1 })
    expect(car.speed).toBeGreaterThan(1)
  })

  it('turns towards +X for left, and the wheel comes back to the middle', () => {
    const car = carAtStart()
    car.x = 0
    run(car, 2, { go: 1 })
    run(car, 0.4, { steer: 1 })
    expect(car.heading).toBeGreaterThan(0.05)
    expect(car.x).toBeGreaterThan(0)
    run(car, 0.6, {})
    expect(car.steer).toBe(0)
  })
})

describe('kerbs, walls and parked cars', () => {
  it('counts driving up a kerb once, slows down and lifts the car', () => {
    const car = carAtStart()
    run(car, 2.5, { go: 1 })
    const before = car.speed
    run(car, 0.35, { steer: 1 })
    while (!car.onKerb.some(Boolean)) step(car, NOTHING)
    run(car, 0.15, { steer: -1 })
    expect(car.lift).toBeGreaterThan(0.01)
    run(car, 0.4, { steer: -1 })
    expect(car.bumps).toBe(1)
    expect(car.speed).toBeLessThan(before * 0.8)
  })

  it('stops against the wall across the end, and can go back', () => {
    const car = carAtStart()
    run(car, 25, { go: 1 })
    expect(car.speed).toBe(0)
    expect(car.z).toBeGreaterThan(155)
    expect(car.z).toBeLessThan(165)
    const { z } = car
    run(car, 4, { brake: 1 })
    expect(car.z).toBeLessThan(z - 2)
  })

  it('is never inside a wall and never stuck, however it is driven', () => {
    // A fixed sequence, so a failure can be repeated.
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let drive = 0; drive < 25; drive++) {
      const car = carAtStart()
      car.z = random() * 130
      if (touches(car.x, car.z, car.heading)) continue
      for (let change = 0; change < 40; change++) {
        const go = random() < 0.65
        const input = { go: Number(go), brake: Number(!go), steer: Math.round(random() * 2 - 1) }
        for (let t = 0; t < 0.3 + random() * 2; t += STEP) step(car, input)
        expect(touches(car.x, car.z, car.heading)).toBe(false)
        expect(surfaceAt(car.x, car.z)).not.toBe('blocked')
      }
      const free = [0, 1, -1].some((steer) =>
        [{ go: 1 }, { brake: 1 }].some((pedal) => {
          const copy = structuredClone(car)
          run(copy, 5, { ...pedal, steer })
          return Math.hypot(copy.x - car.x, copy.z - car.z) > 0.7
        }),
      )
      expect(free, `stuck at ${car.x}, ${car.z}, ${car.heading}`).toBe(true)
    }
  })
})
