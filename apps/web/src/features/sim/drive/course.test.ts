import { describe, expect, it } from 'vitest'
import { GIVE_WAY_Z, LAYOUT, type Turn } from '../layout'
import type { Signal } from '../store'
import { type Course, newCourse, watch } from './course'
import { cancelAfterTurn, flick, type Stalk } from './indicators'
import { type CarState, carAtStart, FRONT, MPH, STEP } from './physics'
import { MIDDLE_X } from './testDriver'

/** Where the examiner speaks of the lights, and pulling up no longer counts. */
const END = 95

const at = (place: Partial<CarState>): CarState => ({ ...carAtStart(), ...place })

type Side = 1 | -1
/** On the road to the lights, or past them: metres ahead and to the left of the middle of the crossroads. */
const near = (
  side: Side,
  ahead: number,
  left: number,
  turned = 0,
  more: Partial<CarState> = {},
): CarState =>
  at({
    x: side * (MIDDLE_X + ahead),
    z: LAYOUT.cross.centreZ - side * left,
    heading: (side * Math.PI) / 2 + turned,
    ...more,
  })

/** Straight on over the crossroads. */
function driveOn(course: Course, side: Side) {
  watch(course, near(side, 0, 1.8), 'off', false, 'green')
  watch(course, near(side, 36, 1.8), 'off', false, 'green')
}

it('has the examiner speak well before the junction', () => {
  const course = newCourse()
  watch(course, at({ z: 44 }), 'off')
  expect(course.stage).toBe('move-off')
  watch(course, at({ z: 45 }), 'off')
  expect(course.stage).toBe('turn')
})

it('keeps the indicator from the start of the turn, not from a wobble or from later', () => {
  const course = newCourse()
  watch(course, at({ z: 142, heading: 0.4 }), 'off')
  watch(course, at({ z: 146, heading: 0, speed: 9 * MPH }), 'left')
  watch(course, at({ z: 153, heading: -0.4, speed: 9 * MPH }), 'right')
  watch(course, at({ z: 161, x: -9, heading: -1.6 }), 'off')
  watch(course, at({ z: 161, x: -END, heading: -1.6, bumps: 2, speed: 21.4 * MPH }), 'left')
  driveOn(course, -1)
  expect(course.soFar).toEqual({
    took: 'right',
    indicated: 'right',
    gaveWay: false,
    keptLeft: true,
    stop: null,
  })
  expect(course.lights).toEqual({
    took: 'ahead',
    indicated: 'off',
    ranRed: false,
    ranAmber: false,
    waited: null,
    keptLeft: true,
  })
})

it('knows who came slowly to the line', () => {
  const course = newCourse()
  watch(course, at({ z: GIVE_WAY_Z - 3, speed: 4.8 * MPH }), 'left')
  watch(course, at({ x: END, z: 158, heading: 1.57 }), 'off')
  driveOn(course, 1)
  expect(course.soFar).toMatchObject({ took: 'left', gaveWay: true })
})

it.each([
  ['left turn, near side', 1.8, END, 158.2, true],
  ['left turn, far side', 1.8, END, 161.8, false],
  ['right turn, far side', 1.8, -END, 161.8, true],
  ['right turn, near side', 1.8, -END, 158.2, false],
  ['arriving on the wrong side', -1.8, END, 158.2, false],
])('knows the left-hand side of the road: %s', (_, arriveX, x, z, keptLeft) => {
  const course = newCourse()
  watch(course, at({ x: arriveX, z: 145 }), 'off')
  // Crossing the middle in the turn itself is not a mistake.
  watch(course, at({ x: -1, z: 157 }), 'off')
  watch(course, at({ x, z }), 'off')
  driveOn(course, x > 0 ? 1 : -1)
  expect(course.soFar?.keptLeft).toBe(keptLeft)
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

it.each([
  [8, 0, true],
  [9.5, 5, true],
  [8, 7, false],
  [12, 0, false],
])('looks at the lowest speed from 10 m before the line: %f m, %d mph', (metres, mph, gaveWay) => {
  const course = newCourse()
  const front = (toLine: number, speed: number) =>
    watch(course, at({ z: GIVE_WAY_Z - FRONT - toLine, speed: speed * MPH }), 'off')
  front(15, 18)
  front(metres, mph)
  // On again: what it did a moment ago still counts.
  front(4, 12)
  front(-2, 12)
  watch(course, at({ x: END, z: 158 }), 'off')
  expect(course.soFar?.gaveWay).toBe(gaveWay)
})

it('does not take reversing back over the line for giving way', () => {
  const course = newCourse()
  watch(course, at({ z: GIVE_WAY_Z - 4, speed: 30 * MPH }), 'off')
  watch(course, at({ z: GIVE_WAY_Z + 1, speed: 20 * MPH }), 'off')
  watch(course, at({ z: GIVE_WAY_Z - 3, speed: -2 * MPH }), 'off')
  watch(course, at({ x: END, z: 158 }), 'off')
  driveOn(course, 1)
  expect(course.soFar?.gaveWay).toBe(false)
})

it('notices a long drive on the wrong side, but forgives a short one', () => {
  const drive = (until: number) => {
    const course = newCourse()
    for (let z = 0; z < 148; z++) watch(course, at({ x: z < until ? -0.5 : 1.8, z }), 'off')
    watch(course, at({ x: END, z: 158 }), 'off')
    driveOn(course, 1)
    return course.soFar?.keptLeft
  }
  expect(drive(80)).toBe(false)
  expect(drive(6)).toBe(true)
})

it('notices the wrong side of the new road, even for somebody who then moves over', () => {
  const course = newCourse()
  watch(course, at({ x: 26, z: 158 }), 'off')
  for (let x = 30; x < 55; x += 5 * STEP) watch(course, at({ x, z: 162, speed: 5 }), 'off')
  watch(course, at({ x: END, z: 158 }), 'off')
  expect(course.soFar?.keptLeft).toBe(false)
})

describe('pulling up', () => {
  /** Drives along the new road and stands still. The kerb on the left is at 1.825 m from the middle of the lane. */
  function pullUp(
    took: Turn,
    out: number,
    fromKerb: number,
    more: Partial<CarState> = {},
    seconds = 3,
  ) {
    const course = newCourse()
    const side = took === 'left' ? 1 : -1
    const z = LAYOUT.cross.centreZ - side * (LAYOUT.cross.halfWidth - 0.86 - fromKerb)
    const place = { x: side * out, z, heading: (side * Math.PI) / 2, ...more }
    watch(course, at({ ...place, x: side * 30, speed: 5 }), 'left')
    watch(course, at({ ...place, speed: 2 }), 'left')
    for (let t = 0; t < seconds; t += STEP) watch(course, at(place), 'off')
    return course.soFar
  }

  it.each(['left', 'right'] as const)('knows a good place after a %s turn', (took) => {
    expect(pullUp(took, took === 'left' ? 43 : 32, 0.3)).toMatchObject({
      took,
      keptLeft: true,
      stop: { side: 'left', close: true, onKerb: false, blocking: false, signalled: true },
    })
  })

  it('knows a driveway, a stop in the road, a kerb and the wrong side', () => {
    expect(pullUp('left', 50, 0.3)?.stop).toMatchObject({ blocking: true })
    expect(pullUp('right', 40, 0.3)?.stop).toMatchObject({ blocking: true })
    expect(pullUp('left', 43, 1.4)?.stop).toMatchObject({ side: 'left', close: false })
    const onKerb: CarState['onKerb'] = [true, false, false, false]
    expect(pullUp('left', 43, 0, { onKerb })?.stop).toMatchObject({ close: false, onKerb: true })
    expect(pullUp('left', 43, 5.2)?.stop).toMatchObject({ side: 'right', blocking: false })
  })

  it('does not take a short stop for pulling up, nor a stop before the examiner has spoken', () => {
    expect(pullUp('left', 43, 0.3, {}, 1.5)).toBeNull()
    const course = newCourse()
    for (let t = 0; t < 5; t += STEP) watch(course, at({ x: 14, z: 158 }), 'off')
    expect(course.stage).not.toBe('next')
    expect(course.soFar).toBeNull()
  })

  it('is remembered while the drive goes on, and the examiner speaks again', () => {
    const course = newCourse()
    const stand = (x: number) => {
      for (let t = 0; t < 3; t += STEP) watch(course, at({ x, z: 157.5, heading: 1.57 }), 'off')
    }
    watch(course, at({ x: 30, z: 157.5, speed: 5 }), 'left')
    expect(course.stage).toBe('next')
    stand(43)
    expect(course.stage).toBe('move-on')
    // Another stop on the way changes nothing.
    stand(70)
    watch(course, at({ x: 94, z: 158 }), 'off')
    expect(course.stage).toBe('move-on')
    watch(course, at({ x: 95, z: 158 }), 'off')
    expect(course.stage).toBe('lights')
    driveOn(course, 1)
    expect(course.soFar?.stop).toMatchObject({ side: 'left', signalled: true })
    expect(course.lights).toMatchObject({ took: 'ahead' })
  })

  it('counts until the examiner speaks of the lights', () => {
    expect(pullUp('left', 94, 0.3)?.stop).toMatchObject({ side: 'left', signalled: true })
    expect(pullUp('left', 95, 0.3)?.stop).toBeNull()
  })
})

describe.each([
  ['east', 1],
  ['west', -1],
] as const)('at the traffic lights in the %s', (_, side) => {
  const LINE = -11.5 - FRONT
  const arrive = () => {
    const course = newCourse()
    watch(course, near(side, -90, 1.8), 'off')
    watch(course, near(side, -30, 1.8), 'off')
    return course
  }
  const cross = (course: Course, signal: Signal) => {
    watch(course, near(side, LINE - 0.1, 1.8, 0, { speed: 3 }), 'off', false, signal)
    watch(course, near(side, LINE + 0.1, 1.8, 0, { speed: 3 }), 'off', false, signal)
  }
  const lightsOf = (course: Course) => {
    driveOn(course, side)
    return course.lights
  }

  it.each([
    ['left', 1, -1.8, 36, true],
    ['left', 1, 1.8, 36, false],
    ['right', -1, 1.8, -36, true],
    ['right', -1, -1.8, -36, false],
  ] as const)(
    'knows a turn to the %s and the side of the new road',
    (took, way, ahead, left, keptLeft) => {
      const course = arrive()
      // A wobble on the way, with the wrong indicator.
      watch(course, near(side, -25, 1.8, 0.4), 'off', false, 'green')
      watch(course, near(side, -20, 1.8), took, false, 'green')
      watch(course, near(side, -6, 1.8, way * 0.4), took, false, 'green')
      watch(course, near(side, ahead, way * 9, (way * Math.PI) / 2), 'off', false, 'green')
      watch(course, near(side, ahead, way * 34, (way * Math.PI) / 2), 'off', false, 'green')
      expect(course.lights).toBeNull()
      watch(course, near(side, ahead, left, (way * Math.PI) / 2), 'off', false, 'green')
      expect(course.soFar).toMatchObject({ took: side === 1 ? 'left' : 'right', keptLeft: true })
      expect(course.lights).toEqual({
        took,
        indicated: took,
        ranRed: false,
        ranAmber: false,
        waited: null,
        keptLeft,
      })
    },
  )

  it('knows an indicator that was on for somebody who went ahead', () => {
    const course = arrive()
    watch(course, near(side, -1, 1.8), 'left', false, 'green')
    watch(course, near(side, 36, -1.8), 'off', false, 'green')
    expect(course.lights).toMatchObject({
      took: 'ahead',
      indicated: 'left',
      keptLeft: false,
    })
  })

  it.each([
    ['red', true],
    ['red-amber', true],
    ['green', false],
    ['amber', false],
  ] as const)('knows who went over the line on %s', (signal, ranRed) => {
    const course = arrive()
    cross(course, signal)
    expect(lightsOf(course)?.ranRed).toBe(ranRed)
  })

  it('does not forget a red light after reversing and waiting for green', () => {
    const course = arrive()
    cross(course, 'red')
    watch(course, near(side, LINE - 1, 1.8, 0, { speed: -1 }), 'off', false, 'red')
    cross(course, 'green')
    expect(lightsOf(course)?.ranRed).toBe(true)
  })

  it('has nothing against a car that is over the line when the light goes red', () => {
    const course = arrive()
    cross(course, 'amber')
    watch(course, near(side, -8, 1.8), 'off', false, 'red')
    expect(lightsOf(course)?.ranRed).toBe(false)
  })

  it.each([
    [0.3, 0, 'red', 'at-line'],
    [3.8, 0, 'red', 'at-line'],
    [4.5, 0, 'red', 'far-back'],
    [25, 0, 'red', null],
    [-0.3, 0, 'red', null],
    [1, 2, 'red', null],
    [1, 0, 'green', null],
  ] as const)(
    'knows where the car waited: %f m before the line at %f m/s on %s',
    (metres, speed, signal, waited) => {
      const course = arrive()
      watch(course, near(side, LINE - metres, 1.8, 0, { speed }), 'off', false, signal)
      expect(lightsOf(course)?.waited).toBe(waited)
    },
  )

  // From 20 mph a car needs 12 m to stop.
  it.each([
    ['standing at the line', 0.5, 0, true],
    ['with room to stop', 14, 20, true],
    ['too close to stop', 10, 20, false],
  ])('judges somebody who crosses on amber by where it came on: %s', (_, metres, mph, ranAmber) => {
    const course = arrive()
    const before = near(side, LINE - metres, 1.8, 0, { speed: mph * MPH })
    watch(course, before, 'off', false, 'green')
    watch(course, before, 'off', false, 'amber')
    cross(course, 'amber')
    expect(lightsOf(course)).toMatchObject({ ranAmber, ranRed: false })
  })

  it('notices the wrong side at the line, and after the lights for more than a moment', () => {
    const wrongAtLine = arrive()
    watch(wrongAtLine, near(side, LINE + 0.1, -1.8), 'off', false, 'green')
    expect(lightsOf(wrongAtLine)?.keptLeft).toBe(false)

    const wrongFor = (metres: number) => {
      const course = arrive()
      cross(course, 'green')
      for (let ahead = 19; ahead < 19 + metres; ahead += 5 * STEP)
        watch(course, near(side, ahead, -1, 0, { speed: 5 }), 'off', false, 'green')
      watch(course, near(side, 36, 1.8), 'off', false, 'green')
      return course.lights?.keptLeft
    }
    expect(wrongFor(4)).toBe(true)
    expect(wrongFor(12)).toBe(false)
  })
})
