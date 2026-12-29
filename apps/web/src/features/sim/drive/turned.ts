import type { Indicator } from '../store'

/** The sine of the angle from straight on that is the start of a turn, near a junction. */
export const TURNING = 0.26

/** Metres on the wrong side of the road that still count as a small mistake. */
export const WRONG_SIDE = 10

export type Turned = { turning: boolean; indicated: Indicator }

/** Keeps the indicator that was on as the turn began. `before`: the car has not reached the junction. */
export function noticeTurn(seen: Turned, turning: boolean, before: boolean, indicator: Indicator) {
  if (turning && !seen.turning) seen.indicated = indicator
  // Straightening up before the junction was only a wobble; after it, the turn has been made.
  if (turning || before) seen.turning = turning
}
