import { describe, expect, it } from 'vitest'
import { LAYOUT } from './layout'
import { CROSSROADS, crossroadsOn, surfaceAt } from './places'

const Z = LAYOUT.cross.centreZ

describe('the world', () => {
  it('has one road without a gap from one crossroads to the other', () => {
    const end = crossroadsOn('east').x + CROSSROADS.reach
    for (let x = -end; x <= end; x += 0.5) {
      expect(surfaceAt(x, Z)).toBe('road')
      if (Math.abs(x) > 12 && Math.abs(Math.abs(x) - 180) > 12)
        expect(surfaceAt(x, Z + 4.8)).toBe('pavement')
    }
    expect(surfaceAt(end + 1, Z)).toBe('blocked')
  })

  it.each(['west', 'east'] as const)('has four ways out of the crossroads in the %s', (side) => {
    const { x, z } = crossroadsOn(side)
    expect(surfaceAt(x, z + 69)).toBe('road')
    expect(surfaceAt(x, z - 69)).toBe('road')
    expect(surfaceAt(x, z + 71)).toBe('blocked')
    for (const [a, b] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      expect(surfaceAt(x + a * 4, z + b * 4)).toBe('road')
      expect(surfaceAt(x + a * 9.4, z + b * 9.4)).toBe('blocked')
    }
    for (const signal of CROSSROADS.signals)
      expect(surfaceAt(x + signal.x, z + signal.z)).toBe('blocked')
  })
})
