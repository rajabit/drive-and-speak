/** Lower than any table, so it is the floor. */
const TABLE_FROM = 0.15
/** A point this close to the phone's own height is one the engine has not worked out yet. */
const BELOW_PHONE = 0.2

/**
 * Height of the surface the learner points at: a table, or 0 for the floor. `heights` are those of
 * points around the middle of the screen. Each may be wrong by a hand's width, but the middle one is steady.
 */
export function surfaceHeight(heights: number[], phone: number): number {
  const known = heights.filter((height) => height < phone - BELOW_PHONE).sort((a, b) => a - b)
  if (known.length === 0 || known.length < heights.length / 2) return 0
  const middle = known[Math.floor(known.length / 2)] as number
  return middle < TABLE_FROM ? 0 : middle
}
