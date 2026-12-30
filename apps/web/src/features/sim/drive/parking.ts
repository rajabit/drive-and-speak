import type { Turn } from '../layout'
import { CENTRE } from '../places'
import type { ParkedResult } from '../store'
import { type Approach, aheadOf, headingAhead, headingLeft, leftOf } from './approach'
import { type CarState, FRONT, HALF_WIDTH, REAR } from './physics'

const { halfWidth, square, bays, parkedCars } = CENTRE
const BAYS_TO = bays.from + bays.count * bays.width
const BACK = halfWidth + bays.length

/** What has been noticed in the car park so far. */
export type Parking = {
  /** The middle of the car is in one of the bays. */
  inBay: boolean
  /** It came in there forwards. Straightening up later changes nothing. */
  forwards: boolean
  /**
   * The way the car last drove forwards along the lane it came in on: 1 as it came in, -1 back
   * again. And along the lane across: 1 to the left as it came in, -1 to the right, 0 not yet.
   */
  onwards: number
  across: number
}
export const newParking = (): Parking => ({
  inBay: false,
  forwards: false,
  onwards: 1,
  across: 0,
})

/** Whether a place lies in a row of bays: beside either lane, on any side of the middle. */
function isInBay(ahead: number, left: number) {
  const along = Math.max(Math.abs(ahead), Math.abs(left))
  const across = Math.min(Math.abs(ahead), Math.abs(left))
  return along > bays.from && along < BAYS_TO && across > halfWidth && across < BACK
}

/** Call after every step beyond the roundabout. `at`: the test centre on that road, if there is one. */
export function watchParking(parking: Parking, at: Approach | null, car: CarState) {
  if (!at) {
    parking.inBay = false
    parking.onwards = 1
    parking.across = 0
    return
  }
  const ahead = aheadOf(at, car.x, car.z)
  const left = leftOf(at, car.x, car.z)
  const inBay = isInBay(ahead, left)
  if (inBay && !parking.inBay) parking.forwards = car.speed > 0
  parking.inBay = inBay
  if (car.speed > 0) noticeWay(parking, at, car, Math.abs(ahead), Math.abs(left))
}

/** A car that turns into a bay points along the other lane, but it is not driving there. */
function noticeWay(
  parking: Parking,
  at: Approach,
  { heading }: CarState,
  ahead: number,
  left: number,
) {
  const onwards = headingAhead(at, heading)
  const across = headingLeft(at, heading)
  const inSquare = Math.max(ahead, left) < square
  if (Math.abs(onwards) > Math.abs(across)) {
    if (inSquare || left < halfWidth) parking.onwards = Math.sign(onwards)
  } else if (inSquare || ahead < halfWidth) parking.across = Math.sign(across)
}

/** The bays beside the lane across are the same ones with the two directions changed over. */
const isAcross = (ahead: number, left: number) => Math.abs(left) > Math.abs(ahead)

const CORNERS = [
  [HALF_WIDTH, FRONT],
  [-HALF_WIDTH, FRONT],
  [HALF_WIDTH, REAR],
  [-HALF_WIDTH, REAR],
] as const

/** Whether the whole outline is in the bay where the middle of the car is. */
export function isInLines(at: Approach, { x, z, heading }: CarState): boolean {
  const ahead = aheadOf(at, x, z)
  const left = leftOf(at, x, z)
  const across = isAcross(ahead, left)
  const middle = Math.abs(across ? left : ahead) - bays.from
  const line = bays.from + Math.floor(middle / bays.width) * bays.width
  for (const [beside, along] of CORNERS) {
    const cornerX = x + along * Math.sin(heading) + beside * Math.cos(heading)
    const cornerZ = z + along * Math.cos(heading) - beside * Math.sin(heading)
    const a = aheadOf(at, cornerX, cornerZ) * Math.sign(ahead)
    const l = leftOf(at, cornerX, cornerZ) * Math.sign(left)
    const out = across ? l : a
    const deep = across ? a : l
    if (out < line || out > line + bays.width || deep < halfWidth || deep > BACK) return false
  }
  return true
}

/** The side of the lane beside the bay, as the learner saw it while driving along that lane. */
function sideOf({ onwards, across }: Parking, ahead: number, left: number): Turn {
  // Never drove along the lane across: then as seen on the way in.
  const toLeft = isAcross(ahead, left) && across !== 0 ? -ahead * across : left * onwards
  return toLeft > 0 ? 'left' : 'right'
}

/** For a car that has come to rest in a bay. */
export const parkedAs = (parking: Parking, at: Approach, car: CarState): ParkedResult => ({
  side: sideOf(parking, aheadOf(at, car.x, car.z), leftOf(at, car.x, car.z)),
  forwards: parking.forwards,
  inLines: isInLines(at, car),
})

/** A bay beside the lane the learner comes in on, and how far ahead of the middle it is. */
export type Bay = { side: Turn; ahead: number }

function isFree({ side, ahead }: Bay, at: Approach) {
  return !parkedCars.some(({ x, z }) => {
    const besideCar = leftOf(at, at.x + x, at.z + z) * (side === 'left' ? 1 : -1)
    return besideCar > 0 && Math.abs(aheadOf(at, at.x + x, at.z + z) - ahead) < bays.width / 2
  })
}

/** The bay the self-driving car takes: away from the gate, but with room to turn before it. */
export function freeBay(at: Approach, side: Turn): Bay {
  const all = Array.from({ length: bays.count }, (_, i) => {
    const second = (i + 1) % bays.count
    return { side, ahead: -bays.from - (second + 0.5) * bays.width }
  })
  return all.find((bay) => isFree(bay, at)) as Bay
}
