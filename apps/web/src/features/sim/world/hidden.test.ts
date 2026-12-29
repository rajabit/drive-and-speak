import { describe, expect, it } from 'vitest'
import { PLACES, type Place } from '../places'
import { type Area, areasFor, isInside, isInTheWay, isPlaceSeen, onlyPlaceSeen } from './hidden'

const [street, east, west] = PLACES as [Place, Place, Place]

describe('the other places', () => {
  it('are hidden from a road along Z, away from its junction', () => {
    expect(onlyPlaceSeen(2.5, 0)).toBe(street)
    expect(onlyPlaceSeen(2.5, 139)).toBe(street)
    expect(onlyPlaceSeen(east.x - 2.5, 100)).toBe(east)
    expect(onlyPlaceSeen(west.x, 215)).toBe(west)
  })

  it('are in view from a junction and from the road between them', () => {
    expect(onlyPlaceSeen(2.5, 141)).toBeNull()
    expect(onlyPlaceSeen(90, 158)).toBeNull()
    expect(onlyPlaceSeen(east.x, 160)).toBeNull()
  })

  it('are lost in the haze at the far end of the road', () => {
    expect(isPlaceSeen(west, null, 90)).toBe(true)
    expect(isPlaceSeen(west, null, east.x)).toBe(false)
    expect(isPlaceSeen(street, null, east.x + 60)).toBe(true)
    expect(isPlaceSeen(street, east, east.x)).toBe(false)
  })
})

describe('the parts of the street', () => {
  const seen = (chunk: string, x: number, z: number) => {
    const areas = areasFor(street, chunk)
    return !areas || isInside(areas, street, x, z)
  }

  it('leaves out the side roads until the learner can look round the corner', () => {
    expect(seen('cross-left__brick', 2.5, 127)).toBe(false)
    expect(seen('cross-right__brick', 2.5, 127)).toBe(false)
    expect(seen('cross-middle__brick', 2.5, 0)).toBe(true)
    expect(seen('cross-left__brick', 2.5, 129)).toBe(true)
    expect(seen('cross-left__brick', 90, 158)).toBe(true)
  })

  it('leaves out the street from the road across its end', () => {
    expect(seen('street-0__brick', 0, 158)).toBe(true)
    expect(seen('street-0__brick', 30, 158)).toBe(false)
    expect(seen('street-3__brick', 90, 158)).toBe(true)
  })

  it('shows the small things once: with every detail nearby, and light further away', () => {
    const stretches = ['street-0', 'street-1', 'street-2', 'street-3']
    const everywhere = [...stretches, 'cross-left', 'cross-middle', 'cross-right']
    const roads = [
      ...Array.from({ length: 190 }, (_, z) => [2.5, z - 25] as const),
      ...Array.from({ length: 500 }, (_, x) => [x - 250, 158] as const),
    ]
    for (const [x, z] of roads)
      for (const stretch of everywhere) {
        const copies = ['near', 'far'].filter((copy) => seen(`${copy}-${stretch}__props`, x, z))
        expect([x, z, stretch, copies.length]).toEqual([
          x,
          z,
          stretch,
          Number(seen(`${stretch}__brick`, x, z)),
        ])
      }
    expect(seen('near-street-3__props', 2.5, 100)).toBe(true)
    expect(seen('near-street-0__props', 2.5, 100)).toBe(false)
  })

  it('never takes the ground away', () => {
    expect(seen('street-2__grass', 90, 158)).toBe(true)
  })
})

describe('the houses that close an edge', () => {
  it('are in the way where the road goes on', () => {
    expect(isInTheWay(east, 'end-west__brick')).toBe(true)
    expect(isInTheWay(west, 'end-west__brick')).toBe(false)
    expect(isInTheWay(west, 'end-east-2__roof')).toBe(true)
    expect(isInTheWay(east, 'end-north__roof')).toBe(false)
    expect(isInTheWay(east, 'west__brick')).toBe(false)
  })
})

describe('areas', () => {
  const areas: Area[] = [
    { x: [-70, -10], z: [-5, 5] },
    { x: [-5, 5], z: [10, 70] },
  ]
  it('are measured from the middle of the place', () => {
    expect(isInside(areas, east, east.x - 40, east.z)).toBe(true)
    expect(isInside(areas, east, east.x + 40, east.z)).toBe(false)
    expect(isInside(areas, west, west.x - 40, west.z)).toBe(true)
    expect(isInside(areas, west, west.x, west.z + 50)).toBe(true)
    expect(isInside(areas, west, west.x, west.z - 50)).toBe(false)
  })
})
