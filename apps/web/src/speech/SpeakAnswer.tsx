import { prompts } from '@ds/content'
import { type AnswerResult, MAX_AUDIO_SECONDS } from '@ds/contracts'
import type { ReactNode } from 'react'
import { defineStrings, useLocale } from '../ui/locale'
import { scoreAnswer } from './api'
import { Tick, Warning } from './marks'
import { SpeechControls } from './SpeechControls'
import { useScoredRecording } from './useScoredRecording'

const useStrings = defineStrings({
  speak: { fa: 'پاسخ دهید', en: 'Answer' },
  again: { fa: 'دوباره پاسخ دهید', en: 'Answer again' },
  received: { fa: 'پاسخ شما دریافت شد.', en: 'Your answer was received.' },
  correct: { fa: 'درست است', en: 'Correct' },
  partly: { fa: 'بخشی از پاسخ درست است', en: 'Partly correct' },
  'off-topic': { fa: 'هنوز پاسخ سؤال نیست', en: 'Not an answer yet' },
  heard: { fa: 'این را شنیدیم', en: 'What we heard' },
  missing: { fa: 'این هم لازم بود', en: 'This was missing' },
  extra: { fa: 'این را هم می‌شود گفت', en: 'You could also say' },
  model: { fa: 'پاسخ نمونه', en: 'Model answer' },
})

type Props = {
  promptId: string
  /** The number plate on screen, for the eyesight check. */
  plate?: string
  /** Off in Test mode: the learner only sees that the answer was received. */
  showFeedback: boolean
  onScored(result: AnswerResult): void
}

/** The learner answers a question in their own words. */
export function SpeakAnswer(props: Props) {
  // A new question starts afresh, without the result of the one before.
  return <OneAnswer key={`${props.promptId} ${props.plate}`} {...props} />
}

function OneAnswer({ promptId, plate, showFeedback, onScored }: Props) {
  const t = useStrings()
  const speech = useScoredRecording({
    maxSeconds: MAX_AUDIO_SECONDS,
    score: (audio) => scoreAnswer(promptId, audio, plate),
    onScored,
  })
  const { result } = speech
  return (
    <SpeechControls speech={speech} label={t(result ? 'again' : 'speak')} once={!showFeedback}>
      {result &&
        (showFeedback ? (
          <AnswerFeedback promptId={promptId} plate={plate} result={result} />
        ) : (
          <p className="flex items-center gap-2 rounded-plate bg-paint p-4 font-semibold">
            <Tick />
            {t('received')}
          </p>
        ))}
    </SpeechControls>
  )
}

type FeedbackProps = { promptId: string; plate?: string; result: AnswerResult }

function AnswerFeedback({ promptId, plate, result }: FeedbackProps) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const prompt = prompts.get(promptId)
  // A missed point is shown as something to say: its first example is always good English.
  const missed = (required: boolean) =>
    prompt?.slot
      ? []
      : (prompt?.keyPoints ?? [])
          .filter(
            (point) => point.required === required && result.missedKeyPointIds.includes(point.id),
          )
          .flatMap((point) => point.examples.slice(0, 1))
  // The number plate is made up on the spot, so its model answer has a gap for it.
  const model = plate ? prompt?.modelAnswer.replace('…', plate) : prompt?.modelAnswer

  return (
    <div className="grid gap-4 rounded-plate bg-paint p-4">
      <div className="grid gap-1">
        <p className="flex items-center gap-2 text-xl font-semibold">
          {result.verdict === 'correct' ? <Tick /> : <Warning />}
          {result.verdict !== 'not-heard' && t(result.verdict)}
        </p>
        <p>{locale === 'fa' ? result.feedbackFa : result.feedback}</p>
      </div>
      <Part title={t('heard')}>
        <English>{result.transcript}</English>
      </Part>
      <Examples title={t('missing')} sentences={missed(true)} />
      <Examples title={t('extra')} sentences={missed(false)} />
      {prompt && (
        <Part title={t('model')}>
          <English>{model}</English>
          {locale === 'fa' && (
            <p>
              {plate
                ? prompt.modelAnswerFa.replace('…', `\u2066${plate}\u2069`)
                : prompt.modelAnswerFa}
            </p>
          )}
        </Part>
      )}
    </div>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  )
}

function Examples({ title, sentences }: { title: string; sentences: string[] }) {
  if (sentences.length === 0) return null
  return (
    <Part title={title}>
      <ul className="grid gap-1">
        {sentences.map((sentence) => (
          <li key={sentence}>
            <English>{sentence}</English>
          </li>
        ))}
      </ul>
    </Part>
  )
}

function English({ children }: { children: ReactNode }) {
  return (
    <p dir="ltr" lang="en-GB" className="font-sans text-lg">
      {children}
    </p>
  )
}
