import { expect, it } from 'vitest'
import { MPH } from './physics'
import { revsAt } from './sound'

it('keeps the engine between idling and a calm 3500 turns a minute', () => {
  expect(revsAt(0, 0)).toBe(800)
  for (let mph = 0; mph <= 60; mph++) {
    expect(revsAt(mph * MPH, 1)).toBeGreaterThanOrEqual(800)
    expect(revsAt(mph * MPH, 1)).toBeLessThan(3500)
  }
})
