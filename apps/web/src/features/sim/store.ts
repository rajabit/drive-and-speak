import { create } from 'zustand'
import type { Turn } from './layout'

export type Indicator = 'left' | 'right' | 'off'

/** What the examiner asks for after the turn. */
export type Next = 'pull-up' | 'continue'
/** What the examiner has said last. */
export type Stage = 'move-off' | 'turn' | 'next'

/** Where and how the learner pulled up. */
export type Stop = {
  /** The side of the road, as the learner sees it. */
  side: Turn
  /** Beside the kerb: other cars can pass, and no wheel is up on it. */
  close: boolean
  onKerb: boolean
  /** In front of somebody's drive. */
  blocking: boolean
  /** The left indicator was on as the car came to a stop. */
  signalled: boolean
}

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
  /** Null when the learner drove on. */
  stop: Stop | null
}

type SimState = {
  phase: 'start' | 'driving' | 'done'
  /** The way the examiner asks for on this drive. */
  asked: Turn
  /** What the examiner asks for after that. */
  next: Next
  /** The car steers and keeps its speed by itself; the learner only says which way. */
  assisted: boolean
  /** The way the learner picked for an assisted drive. */
  picked: Turn | null
  pickedNext: Next | null
  /** The street and the car are loaded and drawn. */
  ready: boolean
  /** Whole miles per hour, so it changes a few times a second at most. */
  mph: number
  indicator: Indicator
  /** Moves on as the car passes the points where the examiner speaks. */
  stage: Stage
  /** Instructions the learner has seen in words: their answers say nothing about listening. */
  read: Stage[]
  result: DriveResult | null
  /** Goes up with each drive, so the 3D side knows to put the car back. */
  drive: number
}

/**
 * Between the screen (`screen/`) and the 3D side (`drive/`). The screen sets `phase` to `driving`,
 * `asked`, `next`, `assisted`, `picked`, `pickedNext` and `read`; the 3D side sets everything else, and `phase` to `done`.
 */
export const useSim = create<SimState>(() => ({
  phase: 'start',
  asked: 'left',
  next: 'pull-up',
  assisted: false,
  picked: null,
  pickedNext: null,
  ready: false,
  mph: 0,
  indicator: 'off',
  stage: 'move-off',
  read: [],
  result: null,
  drive: 0,
}))

export function startDrive(asked: Turn, next: Next, assisted: boolean) {
  useSim.setState(({ drive }) => ({
    phase: 'driving',
    asked,
    next,
    assisted,
    picked: null,
    pickedNext: null,
    mph: 0,
    indicator: 'off',
    stage: 'move-off',
    read: [],
    result: null,
    drive: drive + 1,
  }))
}
