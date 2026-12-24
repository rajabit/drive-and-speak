import type { SafetyQuestion, Scene } from '@ds/contracts'

/** Lessons made up for the tests. Together they use every kind of node. */
const scene = (number: number, id: string, start: string, nodes: Scene['nodes']): Scene => ({
  id,
  number,
  title: id,
  titleFa: id,
  setting: 'driver-seat',
  examiner: 'seated',
  start,
  nodes,
})
const end = { type: 'end' } as const

export const talk = scene(1, 'talk', 'place', {
  place: { type: 'clip', clipId: 'car-park', waitForEnd: false, next: 'greet' },
  greet: { type: 'say', lineId: 'greeting', next: 'reply' },
  reply: { type: 'speak', promptId: 'here-for-test', next: 'done' },
  done: end,
})

export const roundabout = scene(2, 'roundabout', 'approach', {
  approach: { type: 'clip', clipId: 'approach', waitForEnd: true, next: 'exit' },
  exit: {
    type: 'choose',
    lineId: 'second-exit',
    skill: 'directions',
    next: 'done',
    options: [
      { id: 'exit-1', label: 'Exit 1', labelFa: '۱', correct: false, next: 'wrong-way' },
      { id: 'exit-2', label: 'Exit 2', labelFa: '۲', correct: true, next: 'right-way' },
      { id: 'exit-3', label: 'Exit 3', labelFa: '۳', correct: false },
    ],
  },
  'wrong-way': { type: 'clip', clipId: 'exit-1', waitForEnd: true, next: 'done' },
  'right-way': { type: 'clip', clipId: 'exit-2', waitForEnd: true, next: 'done' },
  done: end,
})

export const cabin = scene(3, 'cabin', 'order', {
  order: { type: 'say', lineId: 'check-mirrors', next: 'mirrors' },
  mirrors: { type: 'tap-part', partIds: ['rear-view-mirror', 'wing-mirror'], next: 'done' },
  done: end,
})

export const safety = scene(4, 'safety', 'tell', {
  tell: { type: 'safety-question', kind: 'tell-me', next: 'show' },
  show: { type: 'safety-question', kind: 'show-me', next: 'done' },
  done: end,
})

export const parking = scene(5, 'parking', 'pick', {
  pick: {
    type: 'random',
    branches: [
      { weight: 3, next: 'bay' },
      { weight: 1, next: 'parallel' },
    ],
  },
  bay: { type: 'say', lineId: 'bay', next: 'done' },
  parallel: { type: 'say', lineId: 'parallel', next: 'done' },
  done: end,
})

export const verdict = scene(6, 'verdict', 'split', {
  split: { type: 'result', passed: 'well-done', failed: 'sorry' },
  'well-done': { type: 'say', lineId: 'passed', next: 'done' },
  sorry: { type: 'say', lineId: 'failed', next: 'done' },
  done: end,
})

const tellMe = (number: number, opensBonnet = false): SafetyQuestion => ({
  id: `tell-${number}`,
  kind: 'tell-me',
  number,
  lineId: `tell-${number}-q`,
  promptId: `tell-${number}-a`,
  partIds: ['dipstick'],
  opensBonnet,
})

export const questions: SafetyQuestion[] = [
  tellMe(1),
  tellMe(2, true),
  tellMe(3),
  {
    id: 'show-1',
    kind: 'show-me',
    number: 1,
    lineId: 'show-1-q',
    partIds: ['horn'],
    opensBonnet: false,
  },
]
