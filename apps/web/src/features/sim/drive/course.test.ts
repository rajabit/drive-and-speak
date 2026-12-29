import { expect, it } from 'vitest'
import { GIVE_WAY_Z } from '../layout'
import { newCourse, watch } from './course'
import { cancelAfterTurn, flick, type Stalk } from './indicators'
import { type CarState, carAtStart, MPH } from './physics'

const at = (place: Partial<CarState>): CarState => ({ ...carAtStart(), ...place })

it('has the examiner speak well before the junction', () => {
  const course = newCourse()
  watch(course, at({ z: 44 }), 'off')
  expect(course.instructed).toBe(false)
  watch(course, at({ z: 45 }), 'off')
  expect(course.instructed).toBe(true)
})

it('keeps the indicator from the start of the turn, not from a wobble or from later', () => {
  const course = newCourse()
  watch(course, at({ z: 142, heading: 0.4 }), 'off')
  watch(course, at({ z: 146, heading: 0 }), 'left')
  watch(course, at({ z: 153, heading: -0.4, speed: 9 * MPH }), 'right')
  watch(course, at({ z: 161, x: -9, heading: -1.6 }), 'off')
  watch(course, at({ z: 161, x: -45, heading: -1.6, bumps: 2, speed: 21.4 * MPH }), 'left')
  expect(course.result).toEqual({
    took: 'right',
    indicated: 'right',
    topMph: 21,
    bumps: 2,
    gaveWay: false,
    keptLeft: true,
  })
})

it('knows who came slowly to the line', () => {
  const course = newCourse()
  watch(course, at({ z: GIVE_WAY_Z - 3, speed: 4.8 * MPH }), 'left')
  watch(course, at({ x: 45, z: 158, heading: 1.57 }), 'off')
  expect(course.result).toMatchObject({ took: 'left', gaveWay: true })
})

it.each([
  ['left turn, near side', 1.8, 45, 158.2, true],
  ['left turn, far side', 1.8, 45, 161.8, false],
  ['right turn, far side', 1.8, -45, 161.8, true],
  ['right turn, near side', 1.8, -45, 158.2, false],
  ['arriving on the wrong side', -1.8, 45, 158.2, false],
])('knows the left-hand side of the road: %s', (_, arriveX, x, z, keptLeft) => {
  const course = newCourse()
  watch(course, at({ x: arriveX, z: 145 }), 'off')
  // Crossing the middle in the turn itself is not a mistake.
  watch(course, at({ x: -1, z: 157 }), 'off')
  watch(course, at({ x, z }), 'off')
  expect(course.result?.keptLeft).toBe(keptLeft)
})

it('switches the indicator off after the turn, not while the wheel is still turned', () => {
  const stalk: Stalk = { on: 'off', heading: 0 }
  flick(stalk, 'left', 0)
  cancelAfterTurn(stalk, { heading: 0.3, steer: 0 })
  cancelAfterTurn(stalk, { heading: 1.2, steer: 0.8 })
  expect(stalk.on).toBe('left')
  cancelAfterTurn(stalk, { heading: 1.5, steer: 0.1 })
  expect(stalk.on).toBe('off')
  flick(stalk, 'right', 0)
  flick(stalk, 'right', 0)
  expect(stalk.on).toBe('off')
})

it('does not take reversing back over the line for giving way', () => {
  const course = newCourse()
  watch(course, at({ z: GIVE_WAY_Z - 4, speed: 30 * MPH }), 'off')
  watch(course, at({ z: GIVE_WAY_Z + 1, speed: 20 * MPH }), 'off')
  watch(course, at({ z: GIVE_WAY_Z - 3, speed: -2 * MPH }), 'off')
  watch(course, at({ x: 45, z: 158 }), 'off')
  expect(course.result?.gaveWay).toBe(false)
})

it('notices a long drive on the wrong side, but forgives a short one', () => {
  const drive = (until: number) => {
    const course = newCourse()
    for (let z = 0; z < 148; z++) watch(course, at({ x: z < until ? -0.5 : 1.8, z }), 'off')
    watch(course, at({ x: 45, z: 158 }), 'off')
    return course.result?.keptLeft
  }
  expect(drive(80)).toBe(false)
  expect(drive(6)).toBe(true)
})
