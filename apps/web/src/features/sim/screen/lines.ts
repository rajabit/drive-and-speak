import type { Turn } from '../layout'
import type { Next } from '../store'

export const MOVE_OFF = 's05-move-off'
export const TURN_LINES: Record<Turn, string> = {
  left: 's05-end-of-road-left',
  right: 'road-end-right',
}
export const NEXT_LINES: Record<Next, string> = {
  'pull-up': 's05-pull-up-left',
  continue: 's05-continue-straight',
}
