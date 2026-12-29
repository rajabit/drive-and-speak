import type { Turn } from '../layout'
import type { DriveResult, Next } from '../store'

/** Whether the learner did what the examiner asked, for each of the two instructions. */
export const followed = ({ took, stop }: DriveResult, asked: Turn, next: Next) => ({
  turn: took === asked,
  next: next === 'pull-up' ? stop?.side === 'left' : stop === null,
})
