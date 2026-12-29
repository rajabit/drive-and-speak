import { startDrive } from '../store'

const either = <T>(one: T, other: T) => (Math.random() < 0.5 ? one : other)

/** New instructions each drive, so guessing does not work. */
export const startNew = (assisted: boolean) =>
  startDrive(either('left', 'right'), either('pull-up', 'continue'), assisted)
