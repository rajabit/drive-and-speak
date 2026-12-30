import type { DriveResult, LightsResult, ParkedResult, RoundaboutResult, Stop, Way } from '../store'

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

/** Going in, the indicator tells the others which exit: left, none, or right. */
function entryNote({ took, indicated }: RoundaboutResult): Note {
  const way = took === 1 ? 'left' : took === 2 ? 'off' : 'right'
  const goal = ['for the first exit', 'for the second exit', 'for the third exit', 'to go back'][
    took - 1
  ]
  if (indicated === way)
    return {
      good: true,
      text:
        way === 'off'
          ? 'You did not indicate as you came in. That is correct for the second exit.'
          : `You indicated ${way} as you came to the roundabout.`,
    }
  if (way === 'off')
    return {
      good: false,
      text: `You indicated ${indicated}. For the second exit, do not indicate as you come in.`,
    }
  return {
    good: false,
    text: `Next time, ${goal}, indicate ${way} as you come to the roundabout. Press ${KEY[way]}.`,
  }
}

function exitNotes({ took, indicated, signalledOff }: RoundaboutResult): Note[] {
  if (signalledOff) return [{ good: true, text: 'You indicated left as you left the roundabout.' }]
  // For the first exit there is no exit before: the left indicator is on all the way.
  if (took === 1)
    return indicated === 'left'
      ? [{ good: false, text: 'Keep the left indicator on until you leave the roundabout.' }]
      : []
  return [
    {
      good: false,
      text: `Before you leave, indicate left. Start just after the exit before yours. Press ${KEY.left}.`,
    },
  ]
}

export function roundaboutNotes(result: RoundaboutResult): Note[] {
  return [
    // First, because going the wrong way round is the dangerous mistake.
    result.clockwise
      ? { good: true, text: 'You went round the roundabout clockwise.' }
      : {
          good: false,
          text: 'In Britain, go round a roundabout clockwise. Turn left as you enter it.',
        },
    result.gaveWay
      ? { good: true, text: 'You were ready to give way to traffic from the right.' }
      : {
          good: false,
          text: 'At the give way line, slow down. Give way to traffic from the right.',
        },
    entryNote(result),
    ...exitNotes(result),
    result.keptLeft
      ? { good: true, text: 'You stayed on the left.' }
      : {
          good: false,
          text: 'Drive on the left side of the road, before and after the roundabout.',
        },
  ]
}

export function parkingNotes({ forwards, inLines }: ParkedResult): Note[] {
  return [
    forwards
      ? { good: true, text: 'You drove into the bay forwards.' }
      : { good: false, text: 'You reversed into the bay. Next time, drive in forwards.' },
    inLines
      ? { good: true, text: 'Your car was between the lines.' }
      : {
          good: false,
          text: 'Part of your car was outside the bay. Next time, drive in slowly and straight, and stop inside the lines.',
        },
  ]
}

/** Missed instructions first, then those with something to practise; the drive's order within each. */
export function mostUsefulFirst<T extends { good: boolean; notes: Note[] }>(places: T[]): T[] {
  const rank = ({ good, notes }: T) => (!good ? 0 : notes.some((note) => !note.good) ? 1 : 2)
  return [...places].sort((a, b) => rank(a) - rank(b))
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
