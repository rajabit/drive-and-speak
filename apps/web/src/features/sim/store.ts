import { create } from 'zustand'
import type { Turn } from './layout'

export type Indicator = 'left' | 'right' | 'off'

/** What happened on a drive. The screen turns this into words. */
export type DriveResult = {
  took: Turn
  /** Which indicator was on as the car began to turn. */
  indicated: Indicator
  /** Fastest speed reached, in whole miles per hour. */
  topMph: number
  /** How often a wheel went over the kerb, or the car hit something. */
  bumps: number
  /** Came to the give-way line slowly enough to stop. */
  gaveWay: boolean
  /** On the left-hand side both when arriving at the junction and on the new road. */
  keptLeft: boolean
}

type SimState = {
  phase: 'start' | 'driving' | 'done'
  /** The way the examiner asks for on this drive. */
  asked: Turn
  /** The car steers and keeps its speed by itself; the learner only says which way. */
  assisted: boolean
  /** The way the learner picked for an assisted drive. */
  picked: Turn | null
  /** The street and the car are loaded and drawn. */
  ready: boolean
  /** Whole miles per hour, so it changes a few times a second at most. */
  mph: number
  indicator: Indicator
  /** The car has passed the point where the examiner speaks. */
  instructed: boolean
  result: DriveResult | null
  /** Goes up with each drive, so the 3D side knows to put the car back. */
  drive: number
}

/**
 * Between the screen (`screen/`) and the 3D side (`drive/`). The screen sets `phase` to `driving`,
 * `asked`, `assisted` and `picked`; the 3D side sets everything else, and `phase` to `done`.
 */
export const useSim = create<SimState>(() => ({
  phase: 'start',
  asked: 'left',
  assisted: false,
  picked: null,
  ready: false,
  mph: 0,
  indicator: 'off',
  instructed: false,
  result: null,
  drive: 0,
}))

export function startDrive(asked: Turn, assisted: boolean) {
  useSim.setState(({ drive }) => ({
    phase: 'driving',
    asked,
    assisted,
    picked: null,
    mph: 0,
    indicator: 'off',
    instructed: false,
    result: null,
    drive: drive + 1,
  }))
}
