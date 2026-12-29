import { describe, expect, it } from 'vitest'
import { CROSSROADS } from '../places'
import { lamps, lenses } from './signals'

describe('traffic lights', () => {
  it('light the lenses for each road by itself', () => {
    expect(lamps({ x: 'red', z: 'green' })).toEqual([1, 0, 0, 0, 0, 1])
    expect(lamps({ x: 'amber', z: 'red' })).toEqual([0, 1, 0, 1, 0, 0])
  })

  it('show red and amber together before green', () => {
    expect(lamps({ x: 'red-amber', z: 'red' }).slice(0, 3)).toEqual([1, 1, 0])
  })

  it('put a light just in front of every lens, red at the top', () => {
    const { signals, signalHead, kerbHeight } = CROSSROADS
    expect(lenses).toHaveLength(signals.length * 2 * 3)
    const [pole] = signals as [(typeof signals)[number]]
    const [red, amber, green] = lenses as [
      (typeof lenses)[number],
      (typeof lenses)[number],
      (typeof lenses)[number],
    ]
    expect(red.at[0] - pole.x).toBeCloseTo(signalHead.out + 0.005)
    expect(red.at[1]).toBeCloseTo(kerbHeight + signalHead.red)
    expect(red.at[2]).toBe(pole.z)
    expect(red.at[1]).toBeGreaterThan(amber.at[1])
    expect(amber.at[1]).toBeGreaterThan(green.at[1])
  })

  it('face both ways along the road they are for', () => {
    for (const { lamp, facing } of lenses) expect(facing[lamp < 3 ? 1 : 0]).toBe(0)
    expect(lenses.filter(({ lamp, facing }) => lamp === 0 && facing[0] === -1)).toHaveLength(2)
  })
})
