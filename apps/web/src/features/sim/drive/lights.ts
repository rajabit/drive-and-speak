import { CROSSROADS } from '../places'
import type { Signal } from '../store'
import { aheadOf, endAt, leftOf, toStopLine } from './approach'
import { type CarState, STEP } from './physics'

type Signals = Record<'x' | 'z', Signal>

/** What the two roads see, and for how many seconds. The learner arrives on `x`. */
const CYCLE: readonly { signals: Signals; lasts: number }[] = [
  // The least it lasts: it stays until the learner has waited.
  { signals: { x: 'red', z: 'green' }, lasts: 6 },
  { signals: { x: 'red', z: 'amber' }, lasts: 3 },
  { signals: { x: 'red', z: 'red' }, lasts: 1.5 },
  { signals: { x: 'red-amber', z: 'red' }, lasts: 2 },
  { signals: { x: 'green', z: 'red' }, lasts: 12 },
  { signals: { x: 'amber', z: 'red' }, lasts: 3 },
  { signals: { x: 'red', z: 'red' }, lasts: 1.5 },
  { signals: { x: 'red', z: 'red-amber' }, lasts: 2 },
]

const AT_LINE = 10
const WAIT_AT_LINE = 2
/** Slower than this on the way to the lights is waiting too, however far back. */
const CREEPING = 1.5
const WAIT_ANYWHERE = 6

export type Lights = {
  phase: number
  since: number
  /** Seconds the car has stood still near the line. */
  still: number
  /** Seconds it has stood or crept anywhere on the way to the lights. */
  slow: number
}

export const newLights = (): Lights => ({ phase: 0, since: 0, still: 0, slow: 0 })

const now = ({ phase }: Lights) => CYCLE[phase] as (typeof CYCLE)[number]
/** Always one of the same few objects. */
export const signalsOf = (lights: Lights): Signals => now(lights).signals

/** Whether somebody who sets off now is over the line while it is still green. */
export const staysGreen = (lights: Lights, seconds: number) =>
  now(lights).signals.x === 'green' && now(lights).lasts - lights.since > seconds

/** Call after every step of the car. */
export function changeLights(lights: Lights, car: CarState) {
  const speed = Math.abs(car.speed)
  const at = endAt(car.x).lights
  // On any of its roads: somebody who comes back must not wait for ever either.
  const coming =
    Math.abs(aheadOf(at, car.x, car.z)) < CROSSROADS.reach &&
    Math.abs(leftOf(at, car.x, car.z)) < CROSSROADS.reach
  if (coming && speed < CREEPING) lights.slow += STEP
  lights.still = coming && speed === 0 && toStopLine(car) < AT_LINE ? lights.still + STEP : 0

  lights.since += STEP
  if (lights.since < now(lights).lasts) return
  const waited = lights.still >= WAIT_AT_LINE || lights.slow >= WAIT_ANYWHERE
  if (lights.phase === 0 && !waited) return
  lights.phase = (lights.phase + 1) % CYCLE.length
  lights.since = lights.still = lights.slow = 0
}
