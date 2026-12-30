import { describe, expect, it } from 'vitest'
import type { Signal } from '../store'
import { changeLights, type Lights, newLights, signalsOf } from './lights'
import { type CarState, carAtStart, FRONT, STEP } from './physics'
import { MIDDLE_X } from './testDriver'

/** On the road from the west, the front of the car so many metres before the stop line. */
const before = (metres: number, speed = 0): CarState => ({
  ...carAtStart(),
  x: MIDDLE_X - 11.5 - metres - FRONT,
  z: 160,
  heading: Math.PI / 2,
  speed,
})

/** What each road shows, one after the other, and for how long. */
function show(lights: Lights, car: CarState, seconds: number) {
  const seen: { x: Signal; z: Signal; lasts: number }[] = []
  for (let t = 0; t < seconds; t += STEP) {
    const { x, z } = signalsOf(lights)
    const last = seen.at(-1)
    if (last?.x === x && last.z === z) last.lasts += STEP
    else seen.push({ x, z, lasts: STEP })
    changeLights(lights, car)
  }
  return seen
}

/** Seconds until the learner's road is green. */
function untilGreen(car: CarState, lights = newLights()) {
  show(lights, before(100), 30)
  let seconds = 0
  for (; signalsOf(lights).x !== 'green' && seconds < 60; seconds += STEP) changeLights(lights, car)
  return seconds
}

describe('the traffic lights', () => {
  it('go round in the British order, and never let both roads go', () => {
    const seen = show(newLights(), before(1), 60)
    const order = (road: 'x' | 'z') =>
      seen.map((shown) => shown[road]).filter((signal, i, all) => signal !== all[i - 1])
    expect(order('x').slice(0, 5)).toEqual(['red', 'red-amber', 'green', 'amber', 'red'])
    expect(order('z').slice(0, 5)).toEqual(['green', 'amber', 'red', 'red-amber', 'green'])
    const lasts = (signal: Signal) => seen.find(({ x }) => x === signal)?.lasts
    expect(lasts('red-amber')).toBeCloseTo(2, 1)
    expect(lasts('amber')).toBeCloseTo(3, 1)

    for (const { x, z } of seen) expect([x, z]).toContain('red')
    const changes = seen.map(({ x, z }) => (x === 'red' && z === 'red' ? 'both' : 'one'))
    // From one road to the other there is always a moment when neither may go.
    seen.forEach(({ x, z }, i) => {
      if (z === 'amber' || x === 'amber') expect(changes[i + 1] ?? 'both').toBe('both')
    })
  })

  it('stay red until somebody waits at the line', () => {
    const lights = newLights()
    show(lights, before(30, 5), 60)
    show(lights, before(1), 1.5)
    show(lights, before(0.5, 2), 1)
    show(lights, before(0.5), 1.5)
    expect(signalsOf(lights)).toEqual({ x: 'red', z: 'green' })
    show(lights, before(0.5), 1)
    expect(signalsOf(lights)).toEqual({ x: 'red', z: 'amber' })
  })

  it.each([
    ['at the line', before(1), 9],
    ['too far back', before(40), 13],
    ['creeping', before(25, 1), 13],
    ['over the line', before(-2), 9],
  ])('change for a learner who is %s', (_, car, seconds) => {
    expect(untilGreen(car)).toBeLessThan(seconds)
  })

  it('do not change for a car that is still on its way, or has pulled up long before', () => {
    expect(untilGreen(before(20, 4))).toBeGreaterThan(59)
    expect(untilGreen(before(80))).toBeGreaterThan(59)
  })

  it('come round again for a learner who did not go', () => {
    const greens = show(newLights(), before(1), 90).filter(({ x }) => x === 'green')
    expect(greens.length).toBeGreaterThan(2)
  })
})
