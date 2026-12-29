import type { Indicator } from '../store'

export type Stalk = { on: Indicator; heading: number }

/** The turn after which a real car's indicator goes off by itself. */
const TURNED = Math.PI / 4
const STRAIGHT = 0.25

/** Moves the stalk: the same way again switches it off. */
export function flick(stalk: Stalk, side: 'left' | 'right', heading: number) {
  stalk.on = stalk.on === side ? 'off' : side
  stalk.heading = heading
}

/** Switches the indicator off once the car has turned and the wheel comes back to the middle. */
export function cancelAfterTurn(stalk: Stalk, car: { heading: number; steer: number }) {
  if (stalk.on === 'off') return
  const turned = (car.heading - stalk.heading) * (stalk.on === 'left' ? 1 : -1)
  if (turned > TURNED && Math.abs(car.steer) < STRAIGHT) stalk.on = 'off'
}
