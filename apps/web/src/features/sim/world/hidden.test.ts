import { describe, expect, it } from 'vitest'
import { crossroadsOn, PLACES, type Place, placesFrom } from '../places'
import { type Area, areasFor, isIn, isInside, isInTheWay, isPlaceSeen } from './hidden'

const [street] = PLACES as [Place]
const [east, west] = [crossroadsOn('east'), crossroadsOn('west')]

describe('the other places', () => {
  const at = (x: number, z: number) => PLACES.find((place) => place.x === x && place.z === z)
  const seenFrom = (x: number, z: number, places = PLACES) => {
    const here = places.find((place) => isIn(place, x, z)) as Place
    return places.filter((place) => isPlaceSeen(place, here, x, z))
  }

  it('are hidden from the street, away from its junction', () => {
    expect(seenFrom(2.5, 0)).toEqual([street])
    expect(seenFrom(2.5, 139)).toEqual([street])
    // Level with a roundabout, but with rows of houses between them
    expect(seenFrom(2.5, 20)).toEqual([street])
  })

  it('are in view along the road from the junction, until the haze takes them', () => {
    expect(seenFrom(2.5, 141)).toEqual([street, east, at(320, 160), west, at(-320, 160)])
    expect(seenFrom(east.x + 30, 158)).toEqual([street, east, at(320, 160)])
  })

  it('are in view down every road from the middle of a crossroads', () => {
    const all = [street, east, at(320, 160), at(180, 300), at(180, 20)]
    expect(seenFrom(east.x, 160)).toEqual(all)
    expect(seenFrom(east.x - 14, 158)).toEqual(all)
  })

  it('are hidden round the corner of a crossroads', () => {
    expect(seenFrom(east.x - 2, 100)).toEqual([east, at(180, 300), at(180, 20)])
  })

  it('go on beyond a roundabout: a test centre down each of its other roads', () => {
    const round = at(180, 20) as Place
    const world = placesFrom(round)
    const ends = (places: Place[]) => places.map(({ section, x, z }) => `${section} ${x} ${z}`)
    expect(ends(seenFrom(180, 20, world))).toEqual([
      'crossroads 180 160',
      'roundabout 180 300',
      'roundabout 180 20',
      'centre 320 20',
      'centre 40 20',
      'centre 180 -120',
    ])
    expect(ends(seenFrom(40, 20, world))).toEqual([
      'roundabout 180 20',
      'centre 320 20',
      'centre 40 20',
    ])
    const outer = placesFrom(at(320, 160) as Place)
    expect(ends(seenFrom(320, 20, outer))).toEqual([
      'roundabout 320 160',
      'centre 320 300',
      'centre 320 20',
    ])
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
    const outer = PLACES.find(({ x }) => x === 320) as Place
    expect(isInTheWay(outer, 'end-west__brick')).toBe(true)
    expect(isInTheWay(outer, 'end-west-2__roof')).toBe(true)
    expect(isInTheWay(outer, 'end-east__brick')).toBe(false)
    expect(isInTheWay(outer, 'west__brick')).toBe(false)
    // A road to an edge that is closed
    expect(isInTheWay(outer, 'arm-east__road')).toBe(true)
    expect(isInTheWay(outer, 'arm-west__road')).toBe(false)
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
