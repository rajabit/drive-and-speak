import { MODE_RULES, type NewLearningEvent, type Scene } from '@ds/contracts'
import { latestTest } from '@ds/scoring'
import { describe, expect, it, vi } from 'vitest'
import { createActor } from 'xstate'
import { cabin, parking, questions, roundabout, safety, talk, verdict } from './fixtures'
import { createDriveMachine } from './machine'
import { canResume, pickWeighted, type Run, startRun, upcomingClip } from './run'

const all = [talk, roundabout, cabin, safety, parking, verdict]

type Options = { mode?: 'learning' | 'test'; random?: () => number; run?: Run }

function play(scenes: Scene[], { mode = 'test', random = () => 0, run }: Options = {}) {
  const record = vi.fn<(event: NewLearningEvent) => void>()
  const machine = createDriveMachine({
    scenes: all,
    questions,
    rules: MODE_RULES[mode],
    random,
    now: () => 0,
    record,
  })
  const actor = createActor(machine, { input: run ?? startRun(scenes) }).start()
  return {
    record,
    send: actor.send,
    get state() {
      return actor.getSnapshot().value
    },
    get run() {
      return actor.getSnapshot().context
    },
  }
}
const GOOD = { meaning: 90, clarity: 80 }
const recorded = ({ run }: ReturnType<typeof play>) => run.events

describe('playing a scene', () => {
  it('shows the place, says the line, waits for an answer and finishes', () => {
    const game = play([talk])
    expect(game.state).toBe('intro')
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('saying')
    expect(game.run.clip).toEqual({ id: 'car-park', waitForEnd: false })
    expect(game.run.lineId).toBe('greeting')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('answering')
    game.send({ type: 'ANSWERED', result: GOOD })
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('finished')
    expect(game.record).toHaveBeenCalledExactlyOnceWith({
      type: 'answered',
      source: 'drive',
      sceneId: 'talk',
      promptId: 'here-for-test',
      ...GOOD,
    })
  })

  it('waits for a clip that has to be watched to the end', () => {
    const game = play([roundabout])
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('watching')
    game.send({ type: 'CLIP_ENDED' })
    expect(game.state).toBe('choosing')
    expect(game.run.lineId).toBe('second-exit')
  })

  it('plays every scene in order', () => {
    const game = play(all)
    const seen: string[] = []
    for (let step = 0; step < 100 && game.state !== 'finished'; step++) {
      if (game.state === 'intro') seen.push(game.run.sceneIds[game.run.sceneIndex] ?? '')
      game.send({ type: 'CONTINUE' })
      game.send({ type: 'LINE_ENDED' })
      game.send({ type: 'CLIP_ENDED' })
      game.send({ type: 'ANSWERED', result: GOOD })
      game.send({ type: 'TAPPED', partId: 'horn' })
      game.send({ type: 'CHOSE', optionId: 'exit-2' })
    }
    expect(game.state).toBe('finished')
    expect(seen).toEqual(all.map(({ id }) => id))
  })

  it('starts from any scene', () => {
    const game = play([cabin])
    game.send({ type: 'CONTINUE' })
    expect(game.run.lineId).toBe('check-mirrors')
  })
})

describe('directions', () => {
  function atTheLine(mode: 'learning' | 'test') {
    const game = play([roundabout], { mode })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'CLIP_ENDED' })
    return game
  }

  it('drives down the wrong exit in a test and carries on', () => {
    const game = atTheLine('test')
    game.send({ type: 'CHOSE', optionId: 'exit-1' })
    expect(game.state).toBe('watching')
    expect(game.run.clip?.id).toBe('exit-1')
    expect(game.run.lineId).toBeNull()
    game.send({ type: 'CLIP_ENDED' })
    expect(game.state).toBe('finished')
    expect(game.record).toHaveBeenCalledExactlyOnceWith({
      type: 'direction-chosen',
      source: 'drive',
      sceneId: 'roundabout',
      itemId: 'second-exit',
      correct: false,
      attempt: 1,
    })
  })

  it('falls back to the shared road when a wrong exit has none of its own', () => {
    const game = atTheLine('test')
    game.send({ type: 'CHOSE', optionId: 'exit-3' })
    expect(game.state).toBe('finished')
  })

  it('stays at the line while learning, and counts the attempts', () => {
    const game = atTheLine('learning')
    game.send({ type: 'CHOSE', optionId: 'exit-1' })
    expect(game.state).toBe('correcting')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('choosing')
    game.send({ type: 'CHOSE', optionId: 'exit-3' })
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('choosing')
    expect(game.run.clip?.id).toBe('approach')
    expect(game.run.mistakes).toEqual(['exit-1', 'exit-3'])
    expect(game.run.lineId).toBe('second-exit')
    game.send({ type: 'CHOSE', optionId: 'exit-2' })
    expect(game.state).toBe('confirming')
    game.send({ type: 'CONTINUE' })
    expect(game.run.clip?.id).toBe('exit-2')
    expect(game.record.mock.calls.map(([event]) => event)).toMatchObject([
      { correct: false, attempt: 1 },
      { correct: false, attempt: 2 },
      { correct: true, attempt: 3 },
    ])
  })
})

describe('controls in the car', () => {
  function atTheMirrors(mode: 'learning' | 'test') {
    const game = play([cabin], { mode })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('tapping')
    return game
  }

  it('accepts any of the parts that fit', () => {
    const game = atTheMirrors('test')
    game.send({ type: 'TAPPED', partId: 'wing-mirror' })
    expect(game.state).toBe('finished')
    expect(game.record).toHaveBeenCalledWith(expect.objectContaining({ correct: true, attempt: 1 }))
  })

  it('moves on after a wrong control in a test', () => {
    const game = atTheMirrors('test')
    game.send({ type: 'TAPPED', partId: 'horn' })
    expect(game.state).toBe('finished')
    expect(game.record).toHaveBeenCalledWith(
      expect.objectContaining({ correct: false, chosen: 'horn' }),
    )
  })

  it('gives the instruction again after a wrong control while learning', () => {
    const game = atTheMirrors('learning')
    game.send({ type: 'TAPPED', partId: 'horn' })
    expect(game.state).toBe('correcting')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('saying')
    expect(game.run.lineId).toBe('check-mirrors')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('tapping')
  })

  it('counts seeing the answer as an attempt', () => {
    const game = atTheMirrors('learning')
    game.send({ type: 'SHOW_ANSWER' })
    game.send({ type: 'TAPPED', partId: 'wing-mirror' })
    expect(game.record).toHaveBeenCalledWith(expect.objectContaining({ correct: true, attempt: 2 }))
  })

  it('lets the learner go on once the answer was shown', () => {
    const game = atTheMirrors('learning')
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('tapping')
    game.send({ type: 'SHOW_ANSWER' })
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('finished')
    expect(game.record).not.toHaveBeenCalled()
  })

  it('never shows the answer in a test', () => {
    const game = atTheMirrors('test')
    game.send({ type: 'SHOW_ANSWER' })
    expect(game.run.answerShown).toBe(false)
  })
})

describe('spoken answers', () => {
  function asked(mode: 'learning' | 'test') {
    const game = play([talk], { mode })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'LINE_ENDED' })
    return game
  }

  it('lets a learner read the feedback and try again before going on', () => {
    const game = asked('learning')
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('answering')
    game.send({ type: 'ANSWERED', result: { meaning: 20, clarity: 50 } })
    game.send({ type: 'ANSWERED', result: GOOD })
    expect(game.state).toBe('answering')
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('finished')
    expect(game.record).toHaveBeenCalledTimes(2)
  })

  it('pauses after an answer in a test, and does not ask again when resumed there', () => {
    const game = asked('test')
    game.send({ type: 'ANSWERED', result: GOOD })
    expect(game.state).toBe('received')
    const resumed = play([], { run: structuredClone(game.run) })
    resumed.send({ type: 'CONTINUE' })
    expect(resumed.state).toBe('finished')
    game.send({ type: 'CONTINUE' })
    expect(game.state).toBe('finished')
  })

  it('records nothing when the learner goes on without speaking', () => {
    for (const mode of ['learning', 'test'] as const) {
      const game = asked(mode)
      game.send({ type: 'SKIPPED' })
      expect(game.state).toBe('finished')
      expect(game.record).not.toHaveBeenCalled()
    }
  })
})

describe('safety questions', () => {
  it('asks one tell-me question aloud and one show-me question in the car', () => {
    const game = play([safety], { random: () => 0.5 })
    game.send({ type: 'CONTINUE' })
    expect(game.run.lineId).toBe('tell-2-q')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('answering')
    game.send({ type: 'ANSWERED', result: GOOD })
    game.send({ type: 'CONTINUE' })
    expect(game.run.lineId).toBe('show-1-q')
    game.send({ type: 'LINE_ENDED' })
    expect(game.state).toBe('tapping')
    game.send({ type: 'TAPPED', partId: 'horn' })
    expect(game.state).toBe('finished')
    expect(game.run.askedIds).toEqual(['tell-2', 'show-1'])
  })

  it('never repeats a question while there are others left', () => {
    let askedIds: string[] = []
    const asked: (string | null)[] = []
    for (let round = 0; round < 3; round++) {
      const game = play([safety], { run: startRun([safety], askedIds) })
      game.send({ type: 'CONTINUE' })
      asked.push(game.run.questionId)
      askedIds = game.run.askedIds
    }
    expect(new Set(asked).size).toBe(3)
  })
})

describe('chance and results', () => {
  it('respects the weights', () => {
    const branches = [
      { weight: 3, next: 'bay' },
      { weight: 1, next: 'parallel' },
    ]
    const count = { bay: 0, parallel: 0 }
    for (let i = 0; i < 100; i++)
      count[pickWeighted(branches, () => i / 100).next as keyof typeof count]++
    expect(count).toEqual({ bay: 75, parallel: 25 })
  })

  it('takes one branch per run', () => {
    for (const [roll, lineId] of [
      [0.1, 'bay'],
      [0.9, 'parallel'],
    ] as const) {
      const game = play([parking], { random: () => roll })
      game.send({ type: 'CONTINUE' })
      expect(game.run.lineId).toBe(lineId)
    }
  })

  it('splits on what the learner did in this run', () => {
    for (const [optionId, lineId] of [
      ['exit-2', 'passed'],
      ['exit-3', 'failed'],
    ] as const) {
      const game = play([roundabout, verdict])
      game.send({ type: 'CONTINUE' })
      game.send({ type: 'CLIP_ENDED' })
      game.send({ type: 'CHOSE', optionId })
      game.send({ type: 'CLIP_ENDED' })
      game.send({ type: 'CONTINUE' })
      expect(game.run.lineId).toBe(lineId)
    }
  })
})

describe('the events of a whole test', () => {
  const listen = (run: Run) => {
    const game = play([talk], { run })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'LINE_ENDED' })
    game.send({ type: 'ANSWERED', result: GOOD })
    return game.record.mock.calls[0]?.[0]
  }

  it('carry its id, and those of a practised scene do not', () => {
    const test = { id: '1', mode: 'test' } as const
    expect(listen(startRun([talk], [], test))).toMatchObject({ test })
    expect(listen(startRun([talk]))).not.toHaveProperty('test')
  })

  it('end with the result, so nothing said after it can change it', () => {
    const test = { id: '1', mode: 'test' } as const
    const game = play([], { run: startRun([roundabout, verdict, talk], [], test) })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'CLIP_ENDED' })
    game.send({ type: 'CHOSE', optionId: 'exit-2' })
    game.send({ type: 'CLIP_ENDED' })
    expect(latestTest(recorded(game))).toBeNull()
    game.send({ type: 'CONTINUE' })
    expect(game.run.lineId).toBe('passed')
    const result = latestTest(recorded(game))
    expect(result?.events.map(({ type }) => type)).toEqual(['direction-chosen', 'test-finished'])

    game.send({ type: 'LINE_ENDED' })
    game.send({ type: 'CONTINUE' })
    game.send({ type: 'LINE_ENDED' })
    game.send({ type: 'ANSWERED', result: { meaning: 0, clarity: 0 } })
    expect(recorded(game).at(-1)?.type).toBe('answered')
    expect(latestTest(recorded(game))).toEqual(result)
  })
})

describe('leaving and coming back', () => {
  const saved = (run: Run): Run => JSON.parse(JSON.stringify(run))

  it('repeats the instruction, keeps the attempts and keeps the question', () => {
    const before = play([cabin], { mode: 'learning' })
    before.send({ type: 'CONTINUE' })
    before.send({ type: 'LINE_ENDED' })
    before.send({ type: 'TAPPED', partId: 'horn' })
    const after = play([], { mode: 'learning', run: saved(before.run) })
    after.send({ type: 'CONTINUE' })
    expect(after.state).toBe('saying')
    expect(after.run.lineId).toBe('check-mirrors')
    after.send({ type: 'LINE_ENDED' })
    after.send({ type: 'TAPPED', partId: 'wing-mirror' })
    expect(after.record).toHaveBeenCalledWith(expect.objectContaining({ attempt: 2 }))

    const asking = play([safety])
    asking.send({ type: 'CONTINUE' })
    const again = play([], { run: saved(asking.run), random: () => 0.99 })
    again.send({ type: 'CONTINUE' })
    expect(again.run.questionId).toBe(asking.run.questionId)
  })

  it('refuses a saved run whose lessons have changed', () => {
    const run = startRun([talk])
    const content = { scenes: all, questions }
    expect(canResume(run, content)).toBe(true)
    expect(canResume({ ...run, nodeId: 'gone' }, content)).toBe(false)
    expect(canResume({ ...run, sceneIds: ['gone'] }, content)).toBe(false)
    expect(canResume({ ...run, questionId: 'gone' }, content)).toBe(false)
  })
})

describe('upcomingClip', () => {
  const content = { scenes: all, questions }
  it('looks past the right answer, then into the next scene', () => {
    const run = startRun([roundabout, talk])
    expect(upcomingClip(run, content, false)).toBe('approach')
    expect(upcomingClip({ ...run, nodeId: 'exit' }, content, true)).toBe('exit-2')
    expect(upcomingClip({ ...run, nodeId: 'right-way' }, content, true)).toBe('car-park')
    expect(upcomingClip(startRun([cabin]), content, true)).toBeNull()
  })
})
