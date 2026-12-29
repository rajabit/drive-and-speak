import { describe, expect, it } from 'vitest'
import { surfaceHeight } from './surface'

// The points are what the engine reported in the simulated room of the browser tests.
describe('surfaceHeight', () => {
  it('finds a table among rough points', () => {
    expect(surfaceHeight([0.31, 0.43, 0.28, -0.1, 0.45, 0.38, 0.23, 0.44, 0.31], 1.4)).toBe(0.31)
  })
  it('takes rough points near the floor for the floor', () => {
    expect(surfaceHeight([-0.02, 0.04, 0.07, -0.02, 0.05, 0.02, 0.16, 0.02, 0.06], 1.4)).toBe(0)
  })
  it('uses the floor until the points are known', () => {
    expect(surfaceHeight([], 1.4)).toBe(0)
    expect(surfaceHeight([1.4, 1.4, 1.4, 1.4, 0.5], 1.4)).toBe(0)
  })
})
