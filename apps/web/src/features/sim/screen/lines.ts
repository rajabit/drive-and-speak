import type { Turn } from '../layout'
import type { Exit, Next, Way } from '../store'

export const MOVE_OFF = 's05-move-off'
export const TURN_LINES: Record<Turn, string> = {
  left: 's05-end-of-road-left',
  right: 'road-end-right',
}
export const NEXT_LINES: Record<Next, string> = {
  'pull-up': 's05-pull-up-left',
  continue: 's05-continue-straight',
}
export const LIGHTS_LINES: Record<Way, string> = {
  left: 's06-traffic-lights-left',
  right: 'lights-right',
  ahead: 'lights-ahead',
}
/** The examiner never asks for exit 4, the way back. */
export const EXIT_LINES: Record<Exclude<Exit, 4>, string> = {
  1: 'roundabout-first-exit',
  2: 's06-second-exit',
  3: 'roundabout-third-exit',
}
export const exitLine = (asked: Exit) => EXIT_LINES[asked as Exclude<Exit, 4>]
export const BAY_LINES: Record<Turn, string> = {
  left: 'centre-bay-left',
  right: 'centre-bay-right',
}
