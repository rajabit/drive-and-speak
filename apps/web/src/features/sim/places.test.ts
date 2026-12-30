import { describe, expect, it } from 'vitest'
import { LAYOUT } from './layout'
import { CROSSROADS, crossroadsOn, PLACES, placesFrom, ROUNDABOUT, surfaceAt } from './places'

const Z = LAYOUT.cross.centreZ

describe('the world', () => {
  it('has one road without a gap from one crossroads to the other', () => {
    const end = crossroadsOn('east').x + CROSSROADS.reach
    for (let x = -end; x <= end; x += 0.5) {
      expect(surfaceAt(x, Z)).toBe('road')
      if (Math.abs(x) > 12 && Math.abs(Math.abs(x) - 180) > 12)
        expect(surfaceAt(x, Z + 4.8)).toBe('pavement')
    }
  })

  it.each(['west', 'east'] as const)('has four ways out of the crossroads in the %s', (side) => {
    const { x, z } = crossroadsOn(side)
    expect(surfaceAt(x, z + 69)).toBe('road')
    expect(surfaceAt(x, z - 69)).toBe('road')
    expect(surfaceAt(x, z + 71)).toBe('road')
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

  it('has a roundabout on each of the three ways out, at both ends', () => {
    const roundabouts = PLACES.filter(({ section }) => section === 'roundabout')
    expect(roundabouts).toHaveLength(6)
    for (const { x, z } of roundabouts) {
      const { islandRadius, outerRadius, reach } = ROUNDABOUT
      for (let turn = 0; turn < 360; turn += 3) {
        const at = (out: number) =>
          surfaceAt(
            x + out * Math.sin((turn * Math.PI) / 180),
            z + out * Math.cos((turn * Math.PI) / 180),
          )
        expect(at(islandRadius - 2)).toBe('blocked')
        expect(at(islandRadius - 0.5)).toBe('pavement')
        for (let out = islandRadius + 0.1; out < outerRadius; out += 0.5)
          expect(at(out)).toBe('road')
      }
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        expect(surfaceAt(x + a * (reach - 1), z + b * (reach - 1))).toBe('road')
        // The kerb bends into the road instead of meeting it at a corner.
        expect(surfaceAt(x + a * 17 + b * 4.5, z + b * 17 + a * 4.5)).toBe('road')
        expect(surfaceAt(x + a * 40 + b * 5, z + b * 40 + a * 5)).toBe('pavement')
      }
      expect(surfaceAt(x + 14, z + 14)).toBe('blocked')
    }
  })

  describe.each(PLACES.filter(({ section }) => section === 'roundabout'))(
    'beyond the roundabout at $x, $z',
    (round) => {
      const centres = placesFrom(round).filter(({ section }) => section === 'centre')

      it('has a test centre on each road but the one from the crossroads', () => {
        expect(centres).toHaveLength(3)
        for (const { x, z } of centres) {
          expect(Math.abs(x - round.x) + Math.abs(z - round.z)).toBe(140)
          for (let way = 0; way <= 1; way += 0.005)
            if (way * 140 > 10)
              expect(
                surfaceAt(round.x + (x - round.x) * way, round.z + (z - round.z) * way, round),
              ).toBe('road')
        }
      })

      it('shows one place at each point, and the same ground up to there', () => {
        const world = placesFrom(round)
        for (const one of world)
          for (const other of world)
            if (one !== other && one.section !== 'street' && other.section !== 'street')
              expect(
                Math.max(Math.abs(one.x - other.x), Math.abs(one.z - other.z)),
              ).toBeGreaterThanOrEqual(140)
        const back = crossroadsOn(round.x > 0 ? 'east' : 'west')
        for (let way = 0; way < 0.9; way += 0.02) {
          const x = back.x + (round.x - back.x) * way
          const z = back.z + (round.z - back.z) * way
          for (const beside of [-5, -2, 0, 2, 5]) {
            const [dx, dz] = round.x === back.x ? [beside, 0] : [0, beside]
            expect(surfaceAt(x + dx, z + dz, round)).toBe(surfaceAt(x + dx, z + dz))
          }
        }
      })

      it('has bays on both sides of the lane, and only one way in', () => {
        for (const { x, z, open } of centres) {
          const at = (along: number, across: number) => {
            const [dx, dz] = {
              west: [-along, across],
              east: [along, across],
              north: [across, along],
              south: [across, -along],
            }[open[0] as 'west']
            return surfaceAt(x + (dx as number), z + (dz as number), round)
          }
          expect(at(60, 0)).toBe('road')
          for (const across of [-6, 6])
            for (const along of [11.5, 14.5, 17.5]) expect(at(along, across)).toBe('road')
          expect(at(16, 9.4)).toBe('pavement')
          expect(at(-23, 0)).toBe('road')
          expect(at(-25, 0)).toBe('blocked')
        }
      })
    },
  )
})
