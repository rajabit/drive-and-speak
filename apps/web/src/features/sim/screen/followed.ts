import type { Turn } from '../layout'
import type { DriveResult, Next, Way } from '../store'

/** Whether the learner did what the examiner asked, for each of the three instructions. */
export const followed = (
  { took, stop, lights }: DriveResult,
  asked: Turn,
  next: Next,
  askedLights: Way,
) => ({
  turn: took === asked,
  next: next === 'pull-up' ? stop?.side === 'left' : stop === null,
  lights: lights.took === askedLights,
})
