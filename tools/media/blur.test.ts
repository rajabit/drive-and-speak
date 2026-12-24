import { describe, expect, it } from 'vitest'
import { type Box, blurFrame, boxesForFrame, HOLD_FRAMES } from './blur'

const W = 80
const H = 40

/** Stripes one pixel wide in every plane, so any blurring shows. */
function striped() {
  const frame = new Uint8Array((W * H * 3) / 2)
  for (let i = 0; i < frame.length; i++) frame[i] = i % 2 ? 255 : 0
  return frame
}
const luma = (frame: Uint8Array, x: number, y: number) => frame[y * W + x]

describe('blurFrame', () => {
  it('flattens what is inside the box and leaves the rest', () => {
    const frame = striped()
    blurFrame(frame, W, H, [[0.25, 0.25, 0.5, 0.75]])
    expect(luma(frame, 20, 10)).toBe(luma(frame, 21, 10))
    expect(luma(frame, 0, 0)).toBe(0)
    expect(luma(frame, 1, 0)).toBe(255)
    expect(frame[W * H + 5 * (W / 2) + 10]).toBeGreaterThan(0)
  })
  it('follows a box round the back of the panorama', () => {
    const frame = striped()
    blurFrame(frame, W, H, [[0.9, 0, 1.1, 0.5]])
    expect(luma(frame, W - 1, 0)).not.toBe(255)
    expect(luma(frame, 0, 0)).not.toBe(0)
    expect(luma(frame, W / 2, 0)).toBe(0)
  })
})

describe('boxesForFrame', () => {
  const box: Box = [0.4, 0.4, 0.5, 0.5]
  const detected: Box[][] = Array.from({ length: 30 }, (_, i) => (i === 15 ? [box] : []))

  it('holds a detection over the frames around it, with a margin', () => {
    expect(boxesForFrame(detected, [], 15 - HOLD_FRAMES, 30)).toHaveLength(1)
    expect(boxesForFrame(detected, [], 15 + HOLD_FRAMES, 30)).toHaveLength(1)
    expect(boxesForFrame(detected, [], 16 + HOLD_FRAMES, 30)).toHaveLength(0)
    expect(boxesForFrame(detected, [], 15, 30)[0]?.[0]).toBeLessThan(0.4)
  })
  it('adds boxes drawn by hand for their time only', () => {
    const manual = [{ from: 0.5, to: 1, box }]
    expect(boxesForFrame([], manual, 15, 30)).toEqual([box])
    expect(boxesForFrame([], manual, 14, 30)).toEqual([])
  })
})
