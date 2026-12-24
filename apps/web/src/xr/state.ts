import { create } from 'zustand'

export type ArPhase =
  | 'off'
  | 'starting'
  /** The camera is on, but no floor or table has been found yet. */
  | 'searching'
  /** A surface is under the marker; a tap puts the car there. */
  | 'found'
  | 'placed'
export type ArProblem = 'refused' | 'unsupported' | 'interrupted' | 'failed'
export type ArSize = 'real' | 'table'

type ArState = {
  phase: ArPhase
  /** False while the phone does not know where it is. */
  tracking: boolean
  size: ArSize
  /** Why AR did not start, or stopped by itself. */
  problem: ArProblem | null
}

export const TABLE_SCALE = 0.1

/** What the learner's AR session is doing, whichever engine runs it. */
export const useAr = create<ArState>(() => ({
  phase: 'off',
  tracking: true,
  size: 'real',
  problem: null,
}))

/** Called every frame, so it only passes on what is new. */
export function updateAr(change: Partial<ArState>) {
  const now = useAr.getState()
  const keys = Object.keys(change) as (keyof ArState)[]
  if (keys.some((key) => now[key] !== change[key])) useAr.setState(change)
}

export function problemFrom(error: unknown): ArProblem {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'refused'
  if (name === 'NotSupportedError') return 'unsupported'
  return 'failed'
}
