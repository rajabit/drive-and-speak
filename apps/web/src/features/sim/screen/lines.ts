import type { Turn } from '../layout'

export const MOVE_OFF = 's05-move-off'
export const TURN_LINES: Record<Turn, string> = {
  left: 's05-end-of-road-left',
  right: 'road-end-right',
}
