import type { Scene } from '@ds/contracts'
import { MathUtils } from 'three'

/**
 * `beside`: standing next to the car. `behind`: reading a number plate.
 * `bonnet`: in front of the open bonnet. `driver`: in the driver's seat.
 */
export type ViewpointName = 'driver' | 'beside' | 'behind' | 'bonnet'

export type Viewpoint = {
  position: readonly [number, number, number]
  /** Degrees. 0 looks where the car faces; positive turns the learner to the right. */
  yaw: number
  pitch: number
  /** Above 1 narrows the view, to read something small. */
  zoom: number
}

const EYE_HEIGHT = 1.62

/** The driver's seat comes from the car file; the rest is a person standing near a car. */
export function viewpoint(name: ViewpointName, driverEye: Viewpoint['position']): Viewpoint {
  switch (name) {
    case 'driver':
      return { position: driverEye, yaw: 0, pitch: -8, zoom: 1 }
    case 'beside':
      return { position: [-2.7, EYE_HEIGHT, -2.4], yaw: -30, pitch: -9, zoom: 1 }
    case 'behind':
      return { position: [0, EYE_HEIGHT, -6.5], yaw: 0, pitch: -12, zoom: 2.6 }
    case 'bonnet':
      return { position: [-0.45, EYE_HEIGHT + 0.1, 2.75], yaw: 165, pitch: -38, zoom: 1 }
  }
}

export function chooseViewpoint(
  setting: Scene['setting'],
  { readsPlate, opensBonnet }: { readsPlate: boolean; opensBonnet: boolean },
): ViewpointName {
  if (readsPlate) return 'behind'
  if (opensBonnet) return 'bonnet'
  return setting === 'driver-seat' ? 'driver' : 'beside'
}

const LANDSCAPE_FOV = 58
const PORTRAIT_WIDTH_FOV = 44

/** Vertical field of view. An upright phone needs a taller one, or the cabin will not fit. */
export function fieldOfView(aspect: number): number {
  const across = Math.tan(MathUtils.degToRad(PORTRAIT_WIDTH_FOV / 2))
  const upright = MathUtils.radToDeg(2 * Math.atan(across / aspect))
  return Math.min(80, Math.max(LANDSCAPE_FOV, upright))
}
