import { describe, expect, it } from 'vitest'
import { GIVE_WAY_Z, LAYOUT, surfaceAt } from './layout'

describe('surfaceAt', () => {
  it('starts the learner on the road', () => {
    expect(surfaceAt(LAYOUT.start.x, LAYOUT.start.z)).toBe('road')
  })

  it('goes from road to pavement to garden wall', () => {
    expect(surfaceAt(3.6, 40)).toBe('road')
    expect(surfaceAt(3.7, 40)).toBe('pavement')
    expect(surfaceAt(5.6, 40)).toBe('pavement')
    expect(surfaceAt(5.7, 40)).toBe('blocked')
  })

  it('rounds both corners of the junction', () => {
    for (const side of [1, -1]) {
      expect(surfaceAt(side * 4, GIVE_WAY_Z - 0.3)).toBe('road')
      expect(surfaceAt(side * 4.6, GIVE_WAY_Z - 5.5)).toBe('pavement')
      expect(surfaceAt(side * 9.4, GIVE_WAY_Z - 5)).toBe('blocked')
    }
  })

  it('has road both ways at the end, and none straight on', () => {
    expect(surfaceAt(LAYOUT.speakAgainX, 158)).toBe('road')
    expect(surfaceAt(-LAYOUT.speakAgainX, 162)).toBe('road')
    expect(surfaceAt(0, 170)).toBe('blocked')
  })

  it('blocks parked cars whichever way they face', () => {
    expect(surfaceAt(-2.65, 25.9)).toBe('blocked')
    expect(surfaceAt(63.9, 162.6)).toBe('blocked')
    expect(surfaceAt(62, 161.5)).toBe('road')
  })

  it('blocks signs and poles, and leaves the pavement beside them free', () => {
    for (const { x, z } of LAYOUT.posts) expect(surfaceAt(x, z)).toBe('blocked')
    expect(surfaceAt(4.8, 11.5)).toBe('pavement')
  })
})
