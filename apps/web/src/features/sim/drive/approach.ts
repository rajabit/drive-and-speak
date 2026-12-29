import { LAYOUT } from '../layout'
import { CROSSROADS, crossroadsOn } from '../places'
import { type CarState, FRONT } from './physics'

/**
 * Learners come to a crossroads heading east or west. Measured from its middle, in metres ahead and
 * to the left as they arrive, the two are the same, so everything else is written once.
 */
export const MIDDLE_X = crossroadsOn('east').x

export const aheadOf = (x: number) => Math.abs(x) - MIDDLE_X
export const leftOf = (x: number, z: number) => (LAYOUT.cross.centreZ - z) * Math.sign(x)

/** From the front of the car to the stop line. Negative once it is over. */
export const toStopLine = ({ x, heading }: CarState) =>
  -CROSSROADS.stopLine - aheadOf(x) - FRONT * Math.sin(heading) * Math.sign(x)
