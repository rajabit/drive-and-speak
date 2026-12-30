import { MPH } from './physics'

/** Slow enough to stop if somebody comes. */
const GIVE_WAY_SPEED = 5.5 * MPH
/** Whoever stops a little early has given way too. */
const BEFORE_LINE = 10
const AFTER_LINE = 1
/** Whoever goes back this far from the line arrives anew. */
export const NEW_ARRIVAL = 20

export type AtLine = {
  slowestAtLine: number
  /** Past the line: slowing down or reversing back over it now is not giving way. */
  crossed: boolean
}

export const notAtLine = (): AtLine => ({
  slowestAtLine: Number.POSITIVE_INFINITY,
  crossed: false,
})

/** `toLine`: metres from the front of the car to the give-way line, negative once it is over. */
export function noticeLine(seen: AtLine, toLine: number, speed: number) {
  if (toLine > NEW_ARRIVAL) {
    seen.crossed = false
    seen.slowestAtLine = Number.POSITIVE_INFINITY
  } else if (toLine <= -AFTER_LINE) seen.crossed = true
  else if (toLine < BEFORE_LINE && !seen.crossed)
    seen.slowestAtLine = Math.min(seen.slowestAtLine, speed)
}

export const gaveWay = ({ slowestAtLine }: AtLine) => slowestAtLine <= GIVE_WAY_SPEED
