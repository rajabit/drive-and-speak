import type { Turn } from '../layout'

/** New each drive, so guessing does not work. */
export const randomTurn = (): Turn => (Math.random() < 0.5 ? 'left' : 'right')
