import { startDrive, type Way } from '../store'

const either = <T>(one: T, other: T) => (Math.random() < 0.5 ? one : other)

const WAYS: Way[] = ['left', 'ahead', 'right']

/** New instructions each drive, so guessing does not work. */
export const startNew = (assisted: boolean) =>
  startDrive(
    either('left', 'right'),
    either('pull-up', 'continue'),
    WAYS[Math.floor(Math.random() * WAYS.length)] as Way,
    assisted,
  )
