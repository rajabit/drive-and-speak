import type { AnswerResult, NewLearningEvent, PartId, SceneNode } from '@ds/contracts'
import { buildReport } from '@ds/scoring'
import { type ActorRefFrom, assign, enqueueActions, type SnapshotFrom, setup } from 'xstate'
import {
  type DriveDeps,
  freshQuestion,
  nodeOf,
  partsOf,
  pickQuestion,
  pickWeighted,
  promptOf,
  type Run,
  sceneOf,
} from './run'

type Score = Pick<AnswerResult, 'meaning' | 'clarity'>
type DriveEvent =
  /** The learner, or a timer in the interface, moves on. */
  | { type: 'CONTINUE' }
  | { type: 'LINE_ENDED' }
  | { type: 'CLIP_ENDED' }
  | { type: 'ANSWERED'; result: Score }
  /** Went on without speaking. Not scored, so the report shows no data instead of a zero. */
  | { type: 'SKIPPED' }
  | { type: 'TAPPED'; partId: PartId }
  | { type: 'CHOSE'; optionId: string }
  | { type: 'SHOW_ANSWER' }

type EventOf<T extends DriveEvent['type']> = Extract<DriveEvent, { type: T }>
type NodeOf<T extends SceneNode['type']> = Extract<SceneNode, { type: T }>

/** Plays scenes from the lesson files, one after another. Each state waits for one thing. */
export function createDriveMachine(deps: DriveDeps) {
  const { rules } = deps
  const node = (run: Run) => nodeOf(run, deps)
  const nodeAs = <T extends SceneNode['type']>(run: Run, type: T) => {
    const current = node(run)
    if (current.type !== type) throw new Error(`Expected a "${type}" node at "${run.nodeId}"`)
    return current as NodeOf<T>
  }
  const isNode =
    (...types: SceneNode['type'][]) =>
    ({ context }: { context: Run }) =>
      types.includes(node(context).type)

  const attempt = (run: Run) => run.mistakes.length + (run.answerShown ? 1 : 0) + 1
  const moveTo = (nodeId: string): Partial<Run> => ({ ...freshQuestion, nodeId })
  const follow = (run: Run): Partial<Run> => {
    const current = node(run)
    return 'next' in current ? moveTo(current.next) : {}
  }

  const isRightPart = (run: Run, partId: PartId) => partsOf(run, deps).includes(partId)
  const optionOf = (run: Run, optionId: string) =>
    nodeAs(run, 'choose').options.find(({ id }) => id === optionId)
  const passed = (run: Run) => {
    const report = buildReport(run.events)
    // Practising the last scene alone measures nothing, and nothing measured is not a fail.
    return report.overall === null || report.passed
  }

  const machine = setup({
    types: {
      context: {} as Run,
      input: {} as Run,
      events: {} as DriveEvent,
    },
    actions: {
      follow: assign(({ context }) => follow(context)),
      forgetLine: assign({ lineId: null }),
      record: enqueueActions(({ enqueue, context }, event: NewLearningEvent) => {
        const scoped = {
          ...event,
          sceneId: sceneOf(context, deps).id,
          ...(context.test && { test: context.test }),
        }
        enqueue.assign({ events: [...context.events, { ...scoped, at: deps.now() }] })
        enqueue(() => deps.record(scoped))
      }),
    },
    guards: {
      givesFeedback: () => rules.instantFeedback,
      asksAloud: ({ context }) => promptOf(context, deps) !== null,
      asksForPart: ({ context }) => partsOf(context, deps).length > 0,
    },
  })

  const recordTap = {
    type: 'record' as const,
    params: ({ context, event }: { context: Run; event: EventOf<'TAPPED'> }) => ({
      type: 'part-chosen' as const,
      source: 'drive' as const,
      expected: [...partsOf(context, deps)],
      chosen: event.partId,
      correct: isRightPart(context, event.partId),
      attempt: attempt(context),
    }),
  }
  const recordChoice = {
    type: 'record' as const,
    params: ({ context, event }: { context: Run; event: EventOf<'CHOSE'> }) => {
      const { skill, lineId } = nodeAs(context, 'choose')
      return {
        type: skill === 'directions' ? ('direction-chosen' as const) : ('listened' as const),
        source: 'drive' as const,
        itemId: lineId,
        correct: optionOf(context, event.optionId)?.correct === true,
        attempt: attempt(context),
      }
    },
  }
  const recordScore = {
    type: 'record' as const,
    params: ({ context, event }: { context: Run; event: EventOf<'ANSWERED'> }) => ({
      type: 'answered' as const,
      source: 'drive' as const,
      promptId: promptOf(context, deps) ?? '',
      meaning: event.result.meaning,
      clarity: event.result.clarity,
    }),
  }
  const takeOption = assign<Run, EventOf<'CHOSE'>, undefined, DriveEvent, never>(
    ({ context, event }) =>
      moveTo(optionOf(context, event.optionId)?.next ?? nodeAs(context, 'choose').next),
  )

  const takeRightWay = assign<Run, EventOf<'CONTINUE'>, undefined, DriveEvent, never>(
    ({ context }) => {
      const { options, next } = nodeAs(context, 'choose')
      return moveTo(options.find(({ correct }) => correct)?.next ?? next)
    },
  )

  return machine.createMachine({
    id: 'drive',
    context: ({ input }) => input,
    initial: 'intro',
    states: {
      /** Shows which scene is about to start. */
      intro: {
        on: {
          CONTINUE: [
            // Carrying on a saved run that was left just after the answer.
            {
              guard: ({ context }) => context.answered && !rules.instantFeedback,
              target: 'routing',
              actions: ['forgetLine', 'follow'],
            },
            // Otherwise say the instruction again before waiting for an answer.
            {
              guard: ({ context }) =>
                context.lineId !== null && isNode('speak', 'tap-part')({ context }),
              target: 'saying',
            },
            { target: 'routing' },
          ],
        },
      },
      routing: {
        always: [
          {
            guard: ({ context }) => {
              const current = node(context)
              return current.type === 'clip' && !current.waitForEnd
            },
            target: 'routing',
            reenter: true,
            actions: [
              assign(({ context }) => ({ clip: clipFrom(nodeAs(context, 'clip')) })),
              'follow',
            ],
          },
          {
            guard: isNode('clip'),
            target: 'watching',
            actions: assign(({ context }) => ({ clip: clipFrom(nodeAs(context, 'clip')) })),
          },
          {
            guard: isNode('random'),
            target: 'routing',
            reenter: true,
            actions: assign(({ context }) =>
              moveTo(pickWeighted(nodeAs(context, 'random').branches, deps.random).next),
            ),
          },
          {
            guard: isNode('result'),
            target: 'routing',
            reenter: true,
            actions: [
              {
                type: 'record',
                params: { type: 'test-finished', source: 'drive' },
              },
              assign(({ context }) => {
                const split = nodeAs(context, 'result')
                return { ...moveTo(passed(context) ? split.passed : split.failed), test: null }
              }),
            ],
          },
          {
            guard: isNode('say'),
            target: 'saying',
            actions: assign(({ context }) => ({ lineId: nodeAs(context, 'say').lineId })),
          },
          {
            guard: isNode('safety-question'),
            target: 'saying',
            actions: assign(({ context }) => {
              // A resumed run already has its question.
              if (context.questionId) return {}
              const { kind } = nodeAs(context, 'safety-question')
              const question = pickQuestion(kind, context, deps)
              return {
                questionId: question.id,
                lineId: question.lineId,
                askedIds: [...context.askedIds, question.id],
              }
            }),
          },
          { guard: isNode('speak'), target: 'answering' },
          { guard: isNode('tap-part'), target: 'tapping' },
          {
            guard: isNode('choose'),
            target: 'choosing',
            actions: assign(({ context }) => ({ lineId: nodeAs(context, 'choose').lineId })),
          },
          {
            guard: ({ context }) => context.sceneIndex + 1 < context.sceneIds.length,
            target: 'intro',
            actions: assign(({ context }) => {
              const next = { ...context, sceneIndex: context.sceneIndex + 1 }
              return {
                ...moveTo(sceneOf(next, deps).start),
                sceneIndex: next.sceneIndex,
                lineId: null,
              }
            }),
          },
          { target: 'finished' },
        ],
      },
      saying: {
        on: {
          LINE_ENDED: [
            { guard: 'asksAloud', target: 'answering' },
            { guard: 'asksForPart', target: 'tapping' },
            { target: 'routing', actions: 'follow' },
          ],
        },
      },
      /** Tells the learner it was wrong, then gives the same instruction again. */
      correcting: {
        on: {
          LINE_ENDED: [
            { guard: isNode('choose'), target: 'choosing' },
            { guard: ({ context }) => context.lineId !== null, target: 'saying' },
            { target: 'tapping' },
          ],
        },
      },
      watching: { on: { CLIP_ENDED: { target: 'routing', actions: 'follow' } } },
      answering: {
        on: {
          ANSWERED: [
            {
              guard: 'givesFeedback',
              actions: [recordScore, assign({ answered: true })],
            },
            { target: 'received', actions: [recordScore, assign({ answered: true })] },
          ],
          SKIPPED: { target: 'routing', actions: ['forgetLine', 'follow'] },
          CONTINUE: {
            guard: ({ context }) => context.answered,
            target: 'routing',
            actions: ['forgetLine', 'follow'],
          },
          SHOW_ANSWER: { guard: () => rules.showAnswer, actions: assign({ answerShown: true }) },
        },
      },
      /** A short, calm pause: the learner sees that the answer arrived, not how good it was. */
      received: { on: { CONTINUE: { target: 'routing', actions: ['forgetLine', 'follow'] } } },
      tapping: {
        on: {
          // The answer was shown: the learner may go on, for example past a control they cannot reach.
          CONTINUE: {
            guard: ({ context }) => context.answerShown,
            target: 'routing',
            actions: ['forgetLine', 'follow'],
          },
          TAPPED: [
            {
              guard: ({ context, event }) =>
                rules.instantFeedback && !isRightPart(context, event.partId),
              target: 'correcting',
              actions: [
                recordTap,
                assign(({ context, event }) => ({
                  mistakes: [...context.mistakes, event.partId],
                })),
              ],
            },
            { guard: 'givesFeedback', target: 'confirming', actions: [recordTap, 'follow'] },
            { target: 'routing', actions: [recordTap, 'forgetLine', 'follow'] },
          ],
          SHOW_ANSWER: { guard: () => rules.showAnswer, actions: assign({ answerShown: true }) },
        },
      },
      choosing: {
        on: {
          CONTINUE: {
            guard: ({ context }) => context.answerShown,
            target: 'routing',
            actions: ['forgetLine', takeRightWay],
          },
          CHOSE: [
            {
              guard: ({ context, event }) =>
                rules.instantFeedback && !optionOf(context, event.optionId)?.correct,
              target: 'correcting',
              actions: [
                recordChoice,
                assign(({ context, event }) => ({
                  mistakes: [...context.mistakes, event.optionId],
                })),
              ],
            },
            { guard: 'givesFeedback', target: 'confirming', actions: [recordChoice, takeOption] },
            // As in a real test: a wrong turn is driven, and the examiner carries on from there.
            { target: 'routing', actions: [recordChoice, 'forgetLine', takeOption] },
          ],
          SHOW_ANSWER: { guard: () => rules.showAnswer, actions: assign({ answerShown: true }) },
        },
      },
      /** The right answer was given; the learner sees so before the scene goes on. */
      confirming: { on: { CONTINUE: { target: 'routing', actions: 'forgetLine' } } },
      finished: { type: 'final' },
    },
  })
}

const clipFrom = ({ clipId, waitForEnd }: NodeOf<'clip'>) => ({ id: clipId, waitForEnd })

export type DriveMachine = ReturnType<typeof createDriveMachine>
export type DriveActor = ActorRefFrom<DriveMachine>
export type DriveSnapshot = SnapshotFrom<DriveMachine>
