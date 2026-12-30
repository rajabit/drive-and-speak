import { LAYOUT, type Outline, type Surface } from '../layout'
import { isCornerIn, type Place, surfaceAt } from '../places'

/** Every step is the same length, so the car behaves alike on a slow and a fast computer. */
export const STEP = 1 / 120
export const MPH = 0.44704

/** Metres from the middle of the car, which is where its position is measured. */
export const FRONT = 2.02
export const FRONT_AXLE = 1.22
export const REAR_AXLE = -1.34
export const REAR = -1.98
export const HALF_WIDTH = 0.86
const HALF_TRACK = 0.75
const WHEELBASE = FRONT_AXLE - REAR_AXLE

/** Reaches 30 mph in about 6 seconds. */
const PULL = 2.9
const TOP_SPEED = 31
const ENGINE_BRAKING = 1.1
export const BRAKING = 6.5
const REVERSE_PULL = 1.2
const REVERSE_SPEED = 2
/** How long the brake is held after stopping before the car goes backwards. */
const REVERSE_AFTER = 0.7
const PEDAL_RATE = 4

const FULL_LOCK = 0.62
const STEER_RATE = 1.5
const CENTRE_RATE = 2.6

const PAVEMENT_SPEED = 2.5
/** Touching the same kerb or wall again within this time is still the same bump. */
const SAME_BUMP = 1
const SPRING = 200
const DAMPING = 17

/** What the driver does: pedals from 0 to 1, steering from -1 (right) to 1 (left). */
export type Input = { go: number; brake: number; steer: number }

export type CarState = {
  x: number
  z: number
  heading: number
  /** Metres per second; negative when reversing. */
  speed: number
  /** The steering, as a share of the sharpest turn at this speed. */
  steer: number
  /** Angle of the front wheels. */
  wheels: number
  /** Metres driven, for rolling the wheels. */
  rolled: number
  accelerator: number
  footbrake: number
  reversing: boolean
  heldStill: number
  /** How the body sits on its springs when wheels are up on a kerb. */
  lift: number
  pitch: number
  roll: number
  liftRate: number
  pitchRate: number
  rollRate: number
  onKerb: [boolean, boolean, boolean, boolean]
  bumps: number
  sinceBump: number
}

export function carAtStart(): CarState {
  const { x, z, heading } = LAYOUT.start
  return {
    x,
    z,
    heading: (heading * Math.PI) / 180,
    speed: 0,
    steer: 0,
    wheels: 0,
    rolled: 0,
    accelerator: 0,
    footbrake: 0,
    reversing: false,
    heldStill: 0,
    lift: 0,
    pitch: 0,
    roll: 0,
    liftRate: 0,
    pitchRate: 0,
    rollRate: 0,
    onKerb: [false, false, false, false],
    bumps: 0,
    sinceBump: SAME_BUMP,
  }
}

const towards = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step)

/**
 * Sharpest angle of the front wheels at a speed. An arrow key is all or nothing, so holding one at
 * 8 to 12 mph gives the curve of the junction, and never one that would throw people about.
 */
export function sharpest(speed: number): number {
  const v = Math.abs(speed)
  return Math.min(FULL_LOCK, Math.atan(WHEELBASE / Math.max(1.35 * v, (v * v) / 4, 0.1)))
}

/** Used again for every step, so that driving leaves nothing to tidy up. */
const BOX: Outline = { x: 0, z: 0, sin: 0, cos: 1, front: FRONT, rear: REAR, halfWidth: HALF_WIDTH }

/** Points along the edge of the car. Sharp corners that fit between them: see `isCornerIn`. */
const OUTLINE: readonly (readonly [beside: number, along: number])[] = (() => {
  const points: [number, number][] = []
  for (let i = 0; i <= 10; i++) {
    const along = REAR + ((FRONT - REAR) * i) / 10
    points.push([HALF_WIDTH, along], [-HALF_WIDTH, along])
  }
  for (const beside of [-0.43, 0, 0.43]) points.push([beside, FRONT], [beside, REAR])
  return points
})()

const WHEELS = [
  [HALF_TRACK, FRONT_AXLE],
  [-HALF_TRACK, FRONT_AXLE],
  [HALF_TRACK, REAR_AXLE],
  [-HALF_TRACK, REAR_AXLE],
] as const

const under = (
  x: number,
  z: number,
  sin: number,
  cos: number,
  beside: number,
  along: number,
  round: Place | null,
) => surfaceAt(x + along * sin + beside * cos, z + along * cos - beside * sin, round)

/** Whether the car would be inside a wall or a parked car there. `round`: see `placesFrom`. */
export function touches(
  x: number,
  z: number,
  heading: number,
  round: Place | null = null,
): boolean {
  const sin = Math.sin(heading)
  const cos = Math.cos(heading)
  for (const [beside, along] of OUTLINE)
    if (under(x, z, sin, cos, beside, along, round) === 'blocked') return true
  BOX.x = x
  BOX.z = z
  BOX.sin = sin
  BOX.cos = cos
  return isCornerIn(BOX, round)
}

function bump(car: CarState) {
  if (car.sinceBump >= SAME_BUMP) car.bumps++
  car.sinceBump = 0
}

/** Moves the car on by one `STEP`. `round`: see `placesFrom`. */
export function step(car: CarState, input: Input, round: Place | null = null) {
  car.sinceBump += STEP
  changeSpeed(car, input)
  const wanted = input.steer
  const easing = Math.abs(wanted) < Math.abs(car.steer) || wanted * car.steer < 0
  car.steer = towards(car.steer, wanted, (easing ? CENTRE_RATE : STEER_RATE) * STEP)
  car.wheels = car.steer * sharpest(car.speed)
  if (car.speed !== 0) move(car, round)
  sit(car, round)
}

function changeSpeed(car: CarState, input: Input) {
  // Backwards, the two pedals change places: the key for "back" goes, the other one stops.
  const go = car.reversing ? input.brake : input.go
  const stop = car.reversing ? input.go : input.brake
  car.accelerator = towards(car.accelerator, go, PEDAL_RATE * STEP)
  car.footbrake = towards(car.footbrake, stop, PEDAL_RATE * STEP)

  let v = Math.abs(car.speed)
  if (stop > 0) v -= BRAKING * car.footbrake * STEP
  else if (go > 0) {
    const pull = car.reversing ? REVERSE_PULL * (1 - v / REVERSE_SPEED) : PULL * (1 - v / TOP_SPEED)
    v += car.accelerator * pull * STEP
  } else v -= ENGINE_BRAKING * STEP
  if (car.onKerb.includes(true) && v > PAVEMENT_SPEED) v -= 3 * (v - PAVEMENT_SPEED) * STEP
  v = Math.max(0, v)
  car.speed = car.reversing ? -v : v

  car.heldStill = v === 0 && stop > 0 ? car.heldStill + STEP : 0
  const changes = car.reversing ? car.heldStill > 0 : car.heldStill > REVERSE_AFTER
  if (!changes) return
  car.reversing = !car.reversing
  car.heldStill = car.accelerator = car.footbrake = 0
}

function move(car: CarState, round: Place | null) {
  const far = car.speed * STEP
  const turned = car.heading + (far * Math.tan(car.wheels)) / WHEELBASE
  // The back axle goes where the car points; the front swings round it.
  const x = car.x + (far + REAR_AXLE) * Math.sin(car.heading) - REAR_AXLE * Math.sin(turned)
  const z = car.z + (far + REAR_AXLE) * Math.cos(car.heading) - REAR_AXLE * Math.cos(turned)
  if (!touches(x, z, turned, round)) {
    car.x = x
    car.z = z
    car.heading = turned
    car.rolled += far
    return
  }
  // A corner that would swing into something must not hold the car: it may still go straight.
  const straightX = car.x + far * Math.sin(car.heading)
  const straightZ = car.z + far * Math.cos(car.heading)
  if (Math.abs(car.speed) < 1 && !touches(straightX, straightZ, car.heading, round)) {
    car.x = straightX
    car.z = straightZ
    car.rolled += far
    return
  }
  if (Math.abs(car.speed) > 0.3) {
    bump(car)
    car.pitchRate += Math.min(0.5, car.speed * 0.08)
  }
  car.speed = 0
}

/** The body follows the wheels on its springs, so a kerb is felt as one small jolt. */
function sit(car: CarState, round: Place | null) {
  const sin = Math.sin(car.heading)
  const cos = Math.cos(car.heading)
  for (let i = 0; i < 4; i++) {
    const [beside, along] = WHEELS[i as 0 | 1 | 2 | 3]
    const surface: Surface = under(car.x, car.z, sin, cos, beside, along, round)
    const up = surface !== 'road'
    if (up && !car.onKerb[i]) {
      bump(car)
      car.speed *= 0.8
    }
    // Still up there, so coming down later is not a second bump.
    if (up) car.sinceBump = 0
    car.onKerb[i] = up
  }
  // Plain sums: this runs 120 times a second and should leave nothing to tidy up.
  const height = LAYOUT.kerbHeight
  const a = car.onKerb[0] ? 1 : 0
  const b = car.onKerb[1] ? 1 : 0
  const c = car.onKerb[2] ? 1 : 0
  const d = car.onKerb[3] ? 1 : 0
  const lift = ((a + b + c + d) / 4) * height
  const pitch = (((c + d - a - b) / 2) * height) / WHEELBASE
  const roll = (((a + c - b - d) / 2) * height) / (2 * HALF_TRACK)
  car.liftRate += (SPRING * (lift - car.lift) - DAMPING * car.liftRate) * STEP
  car.pitchRate += (SPRING * (pitch - car.pitch) - DAMPING * car.pitchRate) * STEP
  car.rollRate += (SPRING * (roll - car.roll) - DAMPING * car.rollRate) * STEP
  car.lift += car.liftRate * STEP
  car.pitch += car.pitchRate * STEP
  car.roll += car.rollRate * STEP
}
