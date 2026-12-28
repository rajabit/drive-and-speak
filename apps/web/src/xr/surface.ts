/** Points this close in height belong to the same surface. */
const FLAT_WITHIN = 0.04
/** Lower than any table, so the points are the floor's. */
const TABLE_FROM = 0.2
/** With fewer, a single wrong point could lift the car into the air. */
const ENOUGH = 3

/**
 * Height of the table the learner points at, or 0 for the floor. `heights` are those of the points the
 * phone recognises around the middle of the screen: some lie on things on the table, or behind it.
 */
export function surfaceHeight(heights: number[]): number {
  const sorted = heights.filter((height) => height >= TABLE_FROM).sort((a, b) => a - b)
  if (sorted.length < Math.max(ENOUGH, heights.length / 2)) return 0
  const middle = sorted[Math.floor(sorted.length / 2)] as number
  const near = sorted.filter((height) => Math.abs(height - middle) <= FLAT_WITHIN)
  return near.length >= ENOUGH ? middle : 0
}
