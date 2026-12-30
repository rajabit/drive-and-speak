import type { Turn } from '../layout'
import type { DriveResult, Exit, Next, Way } from '../store'

/** Whether the learner did what the examiner asked, for each of the five instructions. */
export const followed = (
  { took, stop, lights, roundabout, centre }: DriveResult,
  asked: Turn,
  next: Next,
  askedLights: Way,
  askedExit: Exit,
  askedBay: Turn,
) => ({
  turn: took === asked,
  next: next === 'pull-up' ? stop?.side === 'left' : stop === null,
  lights: lights.took === askedLights,
  roundabout: roundabout.took === askedExit,
  centre: centre?.side === askedBay,
})
