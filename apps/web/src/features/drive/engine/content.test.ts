import { line, lines, safetyQuestions, scenes } from '@ds/content'
import { MODE_RULES } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { createActor } from 'xstate'
import { createDriveMachine } from './machine'
import { nodeOf, partsInUse, partsOf, startRun } from './run'

const content = { scenes, questions: safetyQuestions }

/** Plays the real lessons from start to finish, answering at random. */
function playThrough(mode: 'learning' | 'test', chanceRight: number) {
  const machine = createDriveMachine({
    ...content,
    rules: MODE_RULES[mode],
    random: Math.random,
    now: () => 0,
    record: () => {},
  })
  const actor = createActor(machine, { input: startRun(scenes) }).start()
  const said: string[] = []
  const nodes = new Set<string>()
  for (let step = 0; step < 2000; step++) {
    const { value, context } = actor.getSnapshot()
    if (value === 'finished') return { said, nodes, run: context }
    const node = nodeOf(context, content)
    nodes.add(`${context.sceneIds[context.sceneIndex]}/${context.nodeId}`)
    const right = Math.random() < chanceRight
    if (value === 'saying' || value === 'choosing') said.push(line(context.lineId ?? '').id)
    if (value === 'saying' || value === 'correcting') actor.send({ type: 'LINE_ENDED' })
    else if (value === 'watching') actor.send({ type: 'CLIP_ENDED' })
    else if (value === 'answering') {
      const score = right ? 90 : 10
      actor.send({ type: 'ANSWERED', result: { meaning: score, clarity: score } })
      actor.send({ type: 'CONTINUE' })
    } else if (value === 'tapping') {
      const [part = 'horn'] = partsOf(context, content)
      actor.send({ type: 'TAPPED', partId: right ? part : 'roof' })
    } else if (value === 'choosing' && node.type === 'choose') {
      const option = node.options.find(({ correct }) => correct === right)
      actor.send({ type: 'CHOSE', optionId: option?.id ?? '' })
    } else actor.send({ type: 'CONTINUE' })
  }
  throw new Error('The test never ended')
}

describe('the ten real scenes', () => {
  it('has the line that tells the learner to listen again', () => {
    expect(lines.has('s06-incorrect')).toBe(true)
  })

  it('reach the end in both modes, whatever the learner does', () => {
    for (let i = 0; i < 60; i++) {
      playThrough('test', i / 60)
      playThrough('learning', 0.3 + i / 100)
    }
  })

  it('end with the right result', () => {
    expect(playThrough('test', 1).said).toContain('s10-passed')
    expect(playThrough('test', 0).said).toContain('s10-not-passed')
  })

  it('keep the belt on and the engine running once the car has set off', () => {
    const before = (number: number) =>
      partsInUse(startRun(scenes.filter((scene) => scene.number === number)), content)
    expect(before(4)).toEqual([])
    expect(before(10)).toEqual(['seat-belt', 'ignition'])
  })

  it('ask one tell-me and one show-me question', () => {
    const { run } = playThrough('test', 1)
    expect(run.askedIds.map((id) => id.slice(0, 4))).toEqual(['tell', 'show'])
  })

  it('sometimes include an emergency stop, always followed by a manoeuvre', () => {
    const runs = Array.from({ length: 200 }, () => playThrough('test', 1).nodes)
    const stops = runs.filter((nodes) => nodes.has('manoeuvres/stop')).length
    expect(stops).toBeGreaterThan(5)
    expect(stops).toBeLessThan(70)
    const first = ['parallel-order', 'reverse-order', 'forward-order', 'right-order']
    for (const nodes of runs)
      expect(first.filter((id) => nodes.has(`manoeuvres/${id}`))).toHaveLength(1)
  })
})
