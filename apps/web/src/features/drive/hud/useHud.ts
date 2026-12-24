import { line, prompts } from '@ds/content'
import type { AnswerResult, ModeRules, SceneNode } from '@ds/contracts'
import { useMemo } from 'react'
import type { Translate } from '../strings'

export type Notice = {
  tone: 'wrong' | 'right' | 'info'
  text: string
  /** The same in English, when it is also something the learner hears. */
  english?: string
}
export type Choice = {
  id: string
  label: string
  fa: string | null
  /** Points where the road goes, when the choice is a direction. */
  arrow: string | null
  state: 'open' | 'wrong' | 'answer'
}
export type Action = { id: string; label: string; main: boolean; run(): void }

/** What to show, worked out once and drawn twice: on the page, and on signs inside a headset. */
export type HudModel = {
  sign: { text: string; fa: string | null; fromSatNav: boolean } | null
  notice: Notice | null
  choices: Choice[]
  canChoose: boolean
  choose(id: string): void
  speech: {
    promptId: string
    key: string
    /** The plate on the car, when that is what the learner reads out. */
    plate: string | null
    showFeedback: boolean
    onScored(result: AnswerResult): void
  } | null
  modelAnswer: { text: string; fa: string; plate: string | null } | null
  actions: Action[]
}

export type DriveState =
  | 'intro'
  | 'routing'
  | 'saying'
  | 'correcting'
  | 'watching'
  | 'answering'
  | 'tapping'
  | 'choosing'
  | 'confirming'
  | 'finished'

export type HudInput = {
  t: Translate
  rules: ModeRules
  state: DriveState
  node: SceneNode
  stepKey: string
  lineId: string | null
  mistakes: readonly string[]
  answerShown: boolean
  answered: boolean
  unheard: boolean
  promptId: string | null
  plate: string | null
  microphoneBlocked: boolean
  send: {
    choose(id: string): void
    scored(result: AnswerResult): void
    showAnswer(): void
    next(): void
    skip(): void
    replay(): void
  }
}

export function useHud(input: HudInput): HudModel {
  // Signs in the headset are painted pictures, so they should only change when something did.
  // `send` never changes what is shown
  return useMemo(
    () => buildHud(input),
    [
      input.t,
      input.rules,
      input.state,
      input.node,
      input.stepKey,
      input.lineId,
      input.mistakes,
      input.answerShown,
      input.answered,
      input.unheard,
      input.promptId,
      input.plate,
      input.microphoneBlocked,
    ],
  )
}

export const INCORRECT_LINE = 's06-incorrect'

export function buildHud(input: HudInput): HudModel {
  const { t, rules, state, node, lineId, answerShown, promptId, send } = input
  const spoken = lineId ? line(lineId) : null
  const answering = state === 'answering'
  const asking = answering || state === 'tapping' || state === 'choosing'
  const asksChoice =
    node.type === 'choose' && (state === 'choosing' || (state === 'correcting' && lineId !== null))

  const prompt = answering && promptId ? prompts.get(promptId) : undefined
  const actions: Action[] = []
  const add = (id: string, label: string, run: () => void, main = false) =>
    actions.push({ id, label, main, run })
  if (answering && input.answered) add('next', t('next'), send.next, true)
  if (rules.replay && lineId && (asking || state === 'saying'))
    add('replay', t('replay'), send.replay)
  if (rules.showAnswer && asking && !answerShown) add('answer', t('showAnswer'), send.showAnswer)
  if (answering && !input.answered) {
    const label = input.microphoneBlocked
      ? 'noMicrophone'
      : rules.instantFeedback
        ? 'skip'
        : 'cannotAnswer'
    add('skip', t(label), send.skip)
  }

  return {
    sign:
      rules.subtitles && spoken && state !== 'intro'
        ? {
            text: spoken.text,
            fa: rules.translation ? spoken.fa : null,
            fromSatNav: spoken.speaker === 'satnav',
          }
        : null,
    notice: noticeFor(input),
    choices: asksChoice
      ? inRoadOrder(node.options).map((option) => ({
          id: option.id,
          label: option.label,
          fa: rules.translation ? option.labelFa : null,
          arrow: node.skill === 'directions' ? arrowOf(option.id) : null,
          state: input.mistakes.includes(option.id)
            ? 'wrong'
            : answerShown && option.correct
              ? 'answer'
              : 'open',
        }))
      : [],
    canChoose: state === 'choosing',
    choose: send.choose,
    speech:
      answering && promptId
        ? {
            promptId,
            key: input.stepKey,
            plate: input.plate,
            showFeedback: rules.instantFeedback,
            onScored: send.scored,
          }
        : null,
    modelAnswer:
      prompt && answerShown
        ? {
            text: prompt.modelAnswer,
            fa: prompt.modelAnswerFa,
            plate: prompt.slot ? input.plate : null,
          }
        : null,
    actions,
  }
}

function noticeFor({ t, rules, state, node, lineId, ...input }: HudInput): Notice | null {
  const info = (text: string): Notice => ({ tone: 'info', text })
  switch (state) {
    case 'correcting': {
      const { text, fa } = line(INCORRECT_LINE)
      return { tone: 'wrong', text: fa, english: text }
    }
    case 'confirming':
      return { tone: 'right', text: t('correct') }
    case 'saying': {
      if (rules.subtitles || !lineId) return null
      const { speaker } = line(lineId)
      return info(
        t(
          speaker === 'satnav'
            ? 'listenSatNav'
            : speaker === 'examiner'
              ? 'listenExaminer'
              : 'listenNarrator',
        ),
      )
    }
    case 'watching':
      return info(t('watch'))
    case 'answering':
      if (input.microphoneBlocked) return info(t('blockedMicrophone'))
      if (input.unheard) return { tone: 'wrong', text: t('unheard') }
      return input.answered ? null : info(t('answerAloud'))
    case 'tapping':
      return info(t('tapControl'))
    case 'choosing':
      return info(
        t(node.type === 'choose' && node.skill === 'directions' ? 'chooseWay' : 'chooseAnswer'),
      )
    default:
      return null
  }
}

type Side = 'far-left' | 'left' | 'middle' | 'right' | 'far-right'
const ORDER: Side[] = ['far-left', 'left', 'middle', 'right', 'far-right']
/** Option ids say which side they are on: "left", "keep-left", "first-right", "right-reverse". */
function sideOf(id: string): Side {
  if (id === 'turn-left') return 'far-left'
  if (id === 'turn-right') return 'far-right'
  const words = id.split('-')
  if (words.includes('left')) return 'left'
  if (words.includes('right')) return 'right'
  return 'middle'
}

/** Only for ways to go: "stop on the left" is not an arrow to the left. */
function arrowOf(id: string): string | null {
  if (id === 'ahead') return '↑'
  const [, slight, side] = id.match(/^(?:(keep|bear)-|(?:turn|first|second)-)?(left|right)$/) ?? []
  if (!side) return null
  if (slight) return side === 'left' ? '↖' : '↗'
  return side === 'left' ? '←' : '→'
}

/** Left to right as on the road. Exits and places keep the order the lesson gives them. */
export function inRoadOrder<T extends { id: string }>(options: readonly T[]): T[] {
  return [...options].sort((a, b) => ORDER.indexOf(sideOf(a.id)) - ORDER.indexOf(sideOf(b.id)))
}
