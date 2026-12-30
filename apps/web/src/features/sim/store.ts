import { create } from 'zustand'
import type { Turn } from './layout'
import type { Place } from './places'

export type Indicator = 'left' | 'right' | 'off'

/** What the examiner asks for after the turn. */
export type Next = 'pull-up' | 'continue'
/** What the examiner has said last. */
export type Stage = 'move-off' | 'turn' | 'next' | 'move-on' | 'lights' | 'roundabout' | 'centre'

export type Way = Turn | 'ahead'
/** Counted clockwise from the road one comes in on: left, straight on, right, and back again. */
export type Exit = 1 | 2 | 3 | 4
/** What a traffic light shows, in the British order: red, red and amber, green, amber. */
export type Signal = 'red' | 'red-amber' | 'green' | 'amber'

/** What happened at the traffic lights. */
export type LightsResult = {
  took: Way
  /** Which indicator was on as the car began to turn, or crossed the middle. */
  indicated: Indicator
  /** Went over the stop line on red, or on red and amber. */
  ranRed: boolean
  /** Went over it on amber, with room to stop when that came on. */
  ranAmber: boolean
  /** Where the car stood for the red light. Null for a light that was green when it got there. */
  waited: 'at-line' | 'far-back' | null
  /** On the left-hand side both on the way to the lights and on the new road. */
  keptLeft: boolean
}

/** What happened at the roundabout. */
export type RoundaboutResult = {
  took: Exit
  /** Which indicator was on as the car came to the line. */
  indicated: Indicator
  /** The left indicator was on as the car left, after the exit before its own. */
  signalledOff: boolean
  /** Came to the give-way line slowly enough to stop. */
  gaveWay: boolean
  /** Went round clockwise, with the island on the right. */
  clockwise: boolean
  /** On the left-hand side both on the way to the roundabout and on the new road. */
  keptLeft: boolean
}

/** Where and how the learner parked at the test centre. */
export type ParkedResult = {
  /** The side of the lane they were driving along, as they saw it. */
  side: Turn
  /** Drove into the bay, instead of reversing. */
  forwards: boolean
  /** The whole car is between the lines, and not over the front or back of the bay. */
  inLines: boolean
}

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
  lights: LightsResult
  roundabout: RoundaboutResult
  /** Null for somebody who left the roundabout the way they came: the drive ends there. */
  centre: ParkedResult | null
}

type SimState = {
  phase: 'start' | 'driving' | 'done'
  /** The way the examiner asks for on this drive. */
  asked: Turn
  /** What the examiner asks for after that. */
  next: Next
  /** The way the examiner asks for at the traffic lights. */
  askedLights: Way
  /** The exit the examiner asks for at the roundabout. Never the way back. */
  askedExit: Exit
  /** The side the examiner asks for a parking bay on. */
  askedBay: Turn
  /** The car steers and keeps its speed by itself; the learner only says which way. */
  assisted: boolean
  /** The way the learner picked for an assisted drive. */
  picked: Turn | null
  pickedNext: Next | null
  pickedLights: Way | null
  pickedExit: Exit | null
  pickedBay: Turn | null
  /** The lights for each of the two roads of the crossroads. The 3D side changes them. */
  signals: Record<'x' | 'z', Signal>
  /**
   * The roundabout the learner is going to or has passed: from there the world goes on. One of
   * `PLACES`, set by the 3D side.
   */
  round: Place | null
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
 * what the examiner asks for,
 * `assisted`, what the learner picked, and `read`; the 3D side sets everything else, and `phase` to
 * `done`.
 */
export const useSim = create<SimState>(() => ({
  phase: 'start',
  asked: 'left',
  next: 'pull-up',
  askedLights: 'left',
  askedExit: 2,
  askedBay: 'left',
  assisted: false,
  picked: null,
  pickedNext: null,
  pickedLights: null,
  pickedExit: null,
  pickedBay: null,
  round: null,
  signals: { x: 'red', z: 'green' },
  ready: false,
  mph: 0,
  indicator: 'off',
  stage: 'move-off',
  read: [],
  result: null,
  drive: 0,
}))

/** What the examiner asks for on one drive. */
export type Asked = { asked: Turn; next: Next; askedLights: Way; askedExit: Exit; askedBay: Turn }

export function startDrive(asks: Asked, assisted: boolean) {
  useSim.setState(({ drive }) => ({
    phase: 'driving',
    ...asks,
    assisted,
    picked: null,
    pickedNext: null,
    pickedLights: null,
    pickedExit: null,
    pickedBay: null,
    round: null,
    signals: { x: 'red', z: 'green' },
    mph: 0,
    indicator: 'off',
    stage: 'move-off',
    read: [],
    result: null,
    drive: drive + 1,
  }))
}
