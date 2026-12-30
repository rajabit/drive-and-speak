// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playLine } from '../../audio/playLine'
import Sim from '.'
import { PLACES, type Place } from './places'
import { type DriveResult, startDrive, useSim } from './store'

vi.mock('./drive/SimCanvas', () => ({ SimCanvas: () => null }))
vi.mock('../../audio/playLine', () => ({
  playLine: vi.fn(async () => undefined),
  stopLine: vi.fn(),
}))
const record = vi.hoisted(() => vi.fn())
vi.mock('../../progress/store', () => ({ useProgress: { getState: () => ({ record }) } }))

const ROUND = PLACES.find(({ section }) => section === 'roundabout') as Place
const RESULT: DriveResult = {
  took: 'left',
  indicated: 'left',
  gaveWay: true,
  keptLeft: true,
  stop: null,
  topMph: 18,
  bumps: 0,
  lights: {
    took: 'left',
    indicated: 'left',
    ranRed: false,
    ranAmber: false,
    waited: 'at-line',
    keptLeft: true,
  },
  roundabout: {
    took: 1,
    indicated: 'left',
    signalledOff: true,
    gaveWay: true,
    clockwise: true,
    keptLeft: true,
  },
  centre: { side: 'left', forwards: true, inLines: true },
}
const ASKED = {
  asked: 'left',
  next: 'continue',
  askedLights: 'left',
  askedExit: 1,
  askedBay: 'left',
} as const

const open = () =>
  render(
    <MemoryRouter>
      <Sim />
    </MemoryRouter>,
  )
const listened = () =>
  record.mock.calls.filter(([event]) => event.type === 'listened').map(([event]) => event.itemId)

beforeEach(() => record.mockClear())
afterEach(cleanup)

describe('the road', () => {
  it('starts in the street again after an earlier drive', () => {
    useSim.setState({ round: ROUND })
    open()
    expect(useSim.getState().round).toBeNull()
    act(() => useSim.setState({ round: ROUND }))
    act(() => startDrive(ASKED, true))
    expect(useSim.getState().round).toBeNull()
  })

  it.each(['left', 'right'] as const)(
    'does not say which side the bay on the %s is on',
    async (askedBay) => {
      open()
      await act(async () => startDrive({ ...ASKED, askedBay }, false))
      await act(async () => useSim.setState({ stage: 'centre' }))
      expect(screen.getAllByText(/To turn into a bay/).length).toBeGreaterThan(0)
      expect(document.body.textContent).not.toMatch(/bay on the|(turn|to the) (left|right)/i)
      expect(playLine).toHaveBeenLastCalledWith(`centre-bay-${askedBay}`)
    },
  )

  it.each([
    ['Go left', 1],
    ['Go straight on', 2],
    ['Go right', 3],
  ] as const)('takes the right exit for "%s"', async (name, exit) => {
    open()
    await act(async () => startDrive(ASKED, true))
    await act(async () => useSim.setState({ stage: 'roundabout' }))
    fireEvent.click(screen.getByRole('button', { name }))
    expect(useSim.getState().pickedExit).toBe(exit)
  })

  it('keeps all five instructions the learner listened to', () => {
    open()
    act(() => startDrive(ASKED, false))
    act(() => useSim.setState({ phase: 'done', result: RESULT }))
    expect(listened()).toHaveLength(5)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('all five')
  })

  it('says and keeps nothing of an instruction the learner never got to', () => {
    open()
    act(() =>
      startDrive({ ...ASKED, asked: 'right', next: 'pull-up', askedLights: 'right' }, false),
    )
    act(() =>
      useSim.setState({
        phase: 'done',
        result: { ...RESULT, roundabout: { ...RESULT.roundabout, took: 4 }, centre: null },
      }),
    )
    expect(listened()).toHaveLength(4)
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toContain('five')
    expect(screen.getByText('You did not reach the test centre.').textContent).not.toContain(
      'asked',
    )
  })
})
