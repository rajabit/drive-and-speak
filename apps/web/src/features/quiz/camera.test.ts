import { describe, expect, it } from 'vitest'
import { type Point, SEAT_REACH, viewFor } from './camera'

const outside: Point = [-3.2, 1.7, 3.6]
const eye: Point = [-0.37, 1.2, -0.12]

describe('viewFor', () => {
  it('goes round to the back and the other side for a part that is there', () => {
    const view = viewFor('exterior', outside, [0.74, 0.9, -1.95], 2)
    expect(view.position[0]).toBeGreaterThan(0)
    expect(view.position[2]).toBeLessThan(0)
  })

  it('stands further off on a tall screen', () => {
    const wide = viewFor('exterior', outside, null, 2)
    const tall = viewFor('exterior', outside, null, 0.6)
    expect(tall.position[2]).toBeGreaterThan(wide.position[2])
  })

  it('stays in the seat and only turns the head', () => {
    const view = viewFor('interior', eye, [-0.38, 0.4, 0.8], 1)
    expect(view.position).toEqual(eye)
    const reach = Math.hypot(...view.target.map((v, i) => v - (eye[i] as number)))
    expect(reach).toBeCloseTo(SEAT_REACH)
    expect(view.target[1]).toBeLessThan(eye[1])
  })
})
