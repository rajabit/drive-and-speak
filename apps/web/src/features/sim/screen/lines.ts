import type { Turn } from '../layout'
import type { Next, Way } from '../store'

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
