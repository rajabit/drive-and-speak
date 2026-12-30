import { type Exit, startDrive, type Way } from '../store'

const either = <T>(one: T, other: T) => (Math.random() < 0.5 ? one : other)

const WAYS: Way[] = ['left', 'ahead', 'right']
const EXITS: Exit[] = [1, 2, 3]
const oneOf = <T>(all: T[]) => all[Math.floor(Math.random() * all.length)] as T

/** New instructions each drive, so guessing does not work. */
export const startNew = (assisted: boolean) =>
  startDrive(
    {
      asked: either('left', 'right'),
      next: either('pull-up', 'continue'),
      askedLights: oneOf(WAYS),
      askedExit: oneOf(EXITS),
      askedBay: either('left', 'right'),
    },
    assisted,
  )
