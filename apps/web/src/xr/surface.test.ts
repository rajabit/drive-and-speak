import { describe, expect, it } from 'vitest'
import { surfaceHeight } from './surface'

describe('surfaceHeight', () => {
  it('finds a table, even with a cup on it', () => {
    expect(surfaceHeight([0.74, 0.75, 0.75, 0.76, 0.86])).toBe(0.75)
  })
  it('uses the floor when there is no table', () => {
    expect(surfaceHeight([])).toBe(0)
    expect(surfaceHeight([0.01, -0.02, 0.03, 0.9])).toBe(0)
  })
  it('does not trust a few points, or points at all heights', () => {
    expect(surfaceHeight([0.75, 0.75])).toBe(0)
    expect(surfaceHeight([0.3, 0.6, 0.9, 1.2])).toBe(0)
  })
})
