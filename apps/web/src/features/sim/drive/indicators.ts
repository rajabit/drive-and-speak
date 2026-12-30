import type { Indicator } from '../store'

export type Stalk = { on: Indicator; heading: number }

/** The turn after which a real car's indicator goes off by itself. */
const TURNED = Math.PI / 5
const STRAIGHT = 0.25

/** Moves the stalk: the same way again switches it off. */
export function flick(stalk: Stalk, side: 'left' | 'right', heading: number) {
  stalk.on = stalk.on === side ? 'off' : side
  stalk.heading = heading
}

/**
 * Switches the indicator off once the car has turned and the wheel comes back to the middle.
 * `circling`: on a roundabout the wheel comes back several times before the turn is over.
 */
export function cancelAfterTurn(
  stalk: Stalk,
  car: { heading: number; steer: number },
  circling = false,
) {
  if (stalk.on === 'off') return
  // Before the car leaves a roundabout it goes round to the right: the turn to the left begins there.
  if (stalk.on === 'left') stalk.heading = Math.min(stalk.heading, car.heading)
  const turned = (car.heading - stalk.heading) * (stalk.on === 'left' ? 1 : -1)
  if (!circling && turned > TURNED && Math.abs(car.steer) < STRAIGHT) stalk.on = 'off'
}
