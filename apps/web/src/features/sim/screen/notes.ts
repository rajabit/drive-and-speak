import type { DriveResult, LightsResult, Stop, Way } from '../store'

export const LIMIT_MPH = 20

export type Note = { good: boolean; text: string }

const KEY = { left: 'Q', right: 'E' } as const

/** What to say about pulling up, which the examiner asked for. */
export function stopNotes({ side, close, onKerb, blocking, signalled }: Stop): Note[] {
  if (side === 'right')
    return [{ good: false, text: 'Pull up on the left side, next to the kerb.' }]
  return [
    signalled
      ? { good: true, text: 'You indicated left.' }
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
      : { good: true, text: 'You left the driveway clear.' },
  ]
}

function indicatorNote(took: Way, indicated: DriveResult['indicated']): Note {
  if (took === 'ahead')
    return indicated === 'off'
      ? { good: true, text: 'Straight on needs no indicator.' }
      : {
          good: false,
          text: `You indicated ${indicated}, but you went straight on. To go straight on, do not indicate.`,
        }
  if (indicated === took) return { good: true, text: `You indicated ${took} before you turned.` }
  return indicated === 'off'
    ? { good: false, text: `Next time, indicate ${took} before you turn. Press ${KEY[took]}.` }
    : {
        good: false,
        text: `You indicated ${indicated}, but you turned ${took}. Indicate the way you are going.`,
      }
}

// The notes are only for a drive the learner steered, and are grouped by where it happened.

export function junctionNotes({ took, indicated, gaveWay, keptLeft }: DriveResult): Note[] {
  return [
    indicatorNote(took, indicated),
    gaveWay
      ? { good: true, text: 'You gave way.' }
      : { good: false, text: 'At the give way line, slow down and be ready to stop.' },
    keptLeft
      ? { good: true, text: 'You stayed on the left.' }
      : {
          good: false,
          text: 'In Britain, drive on the left side of the road, before and after you turn.',
        },
  ]
}

function lineNote({ ranRed, ranAmber, waited }: LightsResult): Note {
  // Red and amber is said by name: in many countries it means something else.
  if (ranRed)
    return {
      good: false,
      text: 'You went over the stop line too soon. Red means stop, and so does red and amber. Wait for green.',
    }
  if (ranAmber)
    return {
      good: false,
      text: 'You went over the stop line on amber. Amber means stop, if it is safe to stop.',
    }
  if (waited === 'far-back')
    return {
      good: false,
      text: 'At a red light, stop and wait just before the white line, not far back.',
    }
  return {
    good: true,
    text:
      waited === 'at-line'
        ? 'You stopped at the red light and waited for green.'
        : 'The light was green, so you could go.',
  }
}

export function lightsNotes(result: LightsResult): Note[] {
  return [
    lineNote(result),
    indicatorNote(result.took, result.indicated),
    result.keptLeft
      ? { good: true, text: 'You stayed on the left.' }
      : {
          good: false,
          text: 'Drive on the left side of the road, before and after the traffic lights.',
        },
  ]
}

export function driveNotes({ topMph, bumps }: DriveResult): Note[] {
  return [
    topMph > LIMIT_MPH
      ? {
          good: false,
          text: `Your top speed was ${topMph} mph. The limit here is ${LIMIT_MPH}.`,
        }
      : { good: true, text: `You kept to ${LIMIT_MPH} mph.` },
    bumps === 0
      ? { good: true, text: 'You did not touch the kerb.' }
      : {
          good: false,
          text: `You touched the kerb or hit something ${bumps === 1 ? 'once' : bumps === 2 ? 'twice' : `${bumps} times`}. Steer gently.`,
        },
  ]
}
