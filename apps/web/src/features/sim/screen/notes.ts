import type { DriveResult, Stop } from '../store'

export const LIMIT_MPH = 20

export type Note = { good: boolean; text: string }

const KEY = { left: 'Q', right: 'E' } as const

/** What to say about pulling up, which the examiner asked for. */
export function stopNotes({ side, close, onKerb, blocking, signalled }: Stop): Note[] {
  if (side === 'right')
    return [{ good: false, text: 'Pull up on the left side, next to the kerb.' }]
  return [
    signalled
      ? { good: true, text: 'You indicated left as you pulled up.' }
      : {
          good: false,
          text: `Next time, indicate left before you pull up. Press ${KEY.left}.`,
        },
    onKerb
      ? { good: false, text: 'You stopped with a wheel on the kerb. Stop beside it.' }
      : close
        ? { good: true, text: 'You stopped close to the kerb.' }
        : { good: false, text: 'Stop nearer the kerb, so other cars can pass.' },
    blocking
      ? {
          good: false,
          text: 'You stopped in front of a driveway. In a safe place, you do not block anyone.',
        }
      : { good: true, text: 'You did not block a driveway.' },
  ]
}

/** What to say about the driving itself. Only for a drive the learner steered. */
export function drivingNotes({
  took,
  indicated,
  gaveWay,
  keptLeft,
  topMph,
  bumps,
}: DriveResult): Note[] {
  return [
    indicated === took
      ? { good: true, text: 'You used your indicator before you turned.' }
      : indicated === 'off'
        ? {
            good: false,
            text: `Next time, indicate ${took} before you turn. Press ${KEY[took]}.`,
          }
        : {
            good: false,
            text: `You indicated ${indicated}, but you turned ${took}. Indicate the way you are going.`,
          },
    gaveWay
      ? { good: true, text: 'You gave way at the end of the road.' }
      : { good: false, text: 'At the give way line, slow down and be ready to stop.' },
    keptLeft
      ? { good: true, text: 'You stayed on the left side of the road.' }
      : {
          good: false,
          text: 'In Britain, drive on the left side of the road, also after you turn.',
        },
    topMph > LIMIT_MPH
      ? {
          good: false,
          text: `Your top speed was ${topMph} mph. The limit here is ${LIMIT_MPH}.`,
        }
      : { good: true, text: `You kept to the speed limit of ${LIMIT_MPH}.` },
    bumps === 0
      ? { good: true, text: 'You did not touch the kerb.' }
      : {
          good: false,
          text: `You touched the kerb or hit something ${bumps === 1 ? 'once' : bumps === 2 ? 'twice' : `${bumps} times`}. Steer gently.`,
        },
  ]
}
