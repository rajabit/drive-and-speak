import { scenes } from '@ds/content'
import { MODE_RULES } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { buildHud, type HudInput, inRoadOrder } from './useHud'

const ids = (list: string[]) => inRoadOrder(list.map((id) => ({ id }))).map(({ id }) => id)

describe('inRoadOrder', () => {
  it('puts directions where they are on the road', () => {
    expect(ids(['left', 'right', 'ahead'])).toEqual(['left', 'ahead', 'right'])
    expect(ids(['keep-left', 'keep-right', 'turn-left'])).toEqual([
      'turn-left',
      'keep-left',
      'keep-right',
    ])
    expect(ids(['bear-left', 'bear-right', 'turn-back'])).toEqual([
      'bear-left',
      'turn-back',
      'bear-right',
    ])
  })
  it('leaves exits and places alone', () => {
    expect(ids(['exit-1', 'exit-2', 'exit-3'])).toEqual(['exit-1', 'exit-2', 'exit-3'])
    expect(ids(['town', 'hospital', 'station'])).toEqual(['town', 'hospital', 'station'])
  })
})

const node = scenes[5]?.nodes['which-exit']
if (!node) throw new Error('Scene 6 has changed')
const nothing = () => {}
const base: HudInput = {
  t: (key) => key,
  rules: MODE_RULES.learning,
  state: 'choosing',
  node,
  stepKey: 'x',
  lineId: 's06-second-exit',
  mistakes: ['exit-1'],
  answerShown: false,
  answered: false,
  promptId: null,
  plate: null,
  send: {
    choose: nothing,
    scored: nothing,
    showAnswer: nothing,
    next: nothing,
    skip: nothing,
    replay: nothing,
  },
}

describe('buildHud', () => {
  it('helps while learning', () => {
    const hud = buildHud(base)
    expect(hud.sign?.text).toBe('At the roundabout, take the second exit.')
    expect(hud.sign?.fa).toBeTruthy()
    expect(hud.choices.map(({ state }) => state)).toEqual(['wrong', 'open', 'open'])
    expect(hud.actions.map(({ id }) => id)).toEqual(['replay', 'answer'])
    expect(buildHud({ ...base, answerShown: true }).actions.map(({ id }) => id)).toEqual([
      'next',
      'replay',
    ])
  })

  it('gives nothing away in a test', () => {
    const hud = buildHud({ ...base, rules: MODE_RULES.test, mistakes: [] })
    expect(hud.sign).toBeNull()
    expect(hud.actions).toEqual([])
    expect(hud.choices.every(({ fa, state }) => fa === null && state === 'open')).toBe(true)
  })

  it('shows the plate beside the model answer', () => {
    const hud = buildHud({
      ...base,
      state: 'answering',
      node: { type: 'speak', promptId: 's02-read-number-plate', next: 'x' },
      promptId: 's02-read-number-plate',
      answerShown: true,
      plate: 'LB25 XKD',
    })
    expect(hud.modelAnswer?.plate).toBe('LB25 XKD')
  })
})
