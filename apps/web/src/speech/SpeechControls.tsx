import { type ReactNode, useEffect, useRef } from 'react'
import { forgetLimit } from '../account/session'
import { Button } from '../ui/Button'
import { defineStrings } from '../ui/strings'
import { Blocked } from './Blocked'
import { ConsentReminder, ConsentRequest, useConsent } from './consent'
import { Warning } from './marks'
import { useBlock } from './useBlock'
import type { Problem, ScoredRecording } from './useScoredRecording'

const t = defineStrings({
  done: 'Done',
  cancel: 'Cancel',
  asking: 'Your browser is asking to use the microphone. Allow it to start recording.',
  recording: 'Recording. Speak now.',
  hurry: 'Recording is about to stop.',
  left: 'seconds left',
  scoring: 'Checking your recording…',
})

/** What went wrong and what to do about it. */
const problems = defineStrings<Problem>({
  blocked:
    'This page may not use your microphone. Allow it in the site settings next to the page address, then try again.',
  'no-microphone':
    'No microphone is available. Close any other app that is using it, or plug one in, then try again.',
  'nothing-heard': "We didn't hear anything. Move closer to the microphone and try again.",
  offline: "We couldn't reach the server. Check your internet connection and try again.",
  'sign-in-required':
    'Sign in with your LinguaCulture account to have your speaking scored. You can do everything else without an account.',
  'usage-limit':
    'You do not have enough of your AI allowance left. Until it starts again, listen and repeat aloud. The other exercises still work.',
  'daily-budget':
    'Scoring is full for everyone today. Try again tomorrow. The other exercises still work.',
  busy: 'Many people are recording right now. Wait a moment, then try again.',
  'provider-failed': "The scoring service didn't answer. Wait a moment, then try again.",
  'bad-request': "We couldn't read that recording. Please record it again.",
  'unknown-id': "This exercise can't be scored right now. Go on to the next one.",
})

const HURRY_SECONDS = 5
const DASHES = 12

type Props<T> = {
  speech: ScoredRecording<T>
  /** Text on the button that starts recording. */
  label: string
  /** Shown once there is a score, and read out by screen readers. */
  children: ReactNode
  /** No button once there is a result, for answers that count only once. */
  once?: boolean
}

/** Button, consent, recording, waiting and problems: everything around a scored recording. */
export function SpeechControls<T>({ speech, label, children, once = false }: Props<T>) {
  const consented = useConsent((state) => state.given)
  const button = useRef<HTMLButtonElement>(null)
  const { phase, problem, secondsLeft } = speech
  const recording = phase === 'recording'
  const busy = phase === 'asking' || phase === 'scoring'
  const focusButton = () => requestAnimationFrame(() => button.current?.focus())
  const block = useBlock()
  const answered = once && speech.result !== null
  // A recording that is under way is not taken away; the API has the last word on it.
  const blocked = phase === 'idle' && !answered ? block : null
  const panel = useRef<HTMLDivElement>(null)
  // The button that was pressed has made way for the reason, so take the keyboard there.
  useEffect(() => {
    if (blocked && problem) panel.current?.focus()
  }, [blocked !== null, problem])

  if (phase === 'consent')
    return (
      <ConsentRequest
        onAgree={() => {
          speech.agree()
          focusButton()
        }}
        onDecline={() => {
          speech.decline()
          focusButton()
        }}
      />
    )

  const status = {
    idle: null,
    asking: t('asking'),
    recording: secondsLeft <= HURRY_SECONDS ? t('hurry') : t('recording'),
    scoring: t('scoring'),
  }[phase]

  return (
    <div className="grid gap-3 text-tarmac">
      {recording && <Meter level={speech.level} secondsLeft={secondsLeft} />}
      <output className="grid gap-3 empty:hidden">
        {status && <p className="rounded-plate bg-paint px-4 py-2 font-semibold">{status}</p>}
        {phase === 'idle' && problem && !blocked && (
          <p className="flex gap-2 rounded-plate bg-paint p-4">
            <Warning />
            {problems(problem)}
          </p>
        )}
        {phase === 'idle' && speech.result && children}
      </output>
      {blocked && (
        <Blocked
          ref={panel}
          limit={blocked === 'sign-in' ? null : blocked}
          onRetry={() => {
            forgetLimit()
            focusButton()
          }}
        />
      )}
      {!answered && !blocked && (
        <div className="flex flex-wrap gap-2">
          {/* One button for start and stop, never disabled, so the keyboard keeps its place. */}
          <Button
            ref={button}
            tone="record"
            className="flex-1 aria-disabled:opacity-50"
            aria-disabled={busy}
            onClick={() => {
              if (recording) speech.stop()
              else if (!busy) speech.start()
            }}
          >
            {recording ? t('done') : label}
          </Button>
          {(recording || phase === 'asking') && (
            <Button
              tone="plain"
              onClick={() => {
                speech.cancel()
                focusButton()
              }}
            >
              {t('cancel')}
            </Button>
          )}
        </div>
      )}
      {consented && phase === 'idle' && !blocked && <ConsentReminder />}
    </div>
  )
}

/** Road markings that fill up with the voice. Screen readers get the status text instead. */
function Meter({ level, secondsLeft }: { level: number; secondsLeft: number }) {
  const lit = Math.round(level * DASHES)
  return (
    <div aria-hidden="true" className="grid gap-2 rounded-plate bg-tarmac p-4 text-paint">
      <div className="flex items-center justify-between gap-3">
        <span className="size-4 rounded-full bg-stop ring-2 ring-paint" />
        <span className="tabular-nums">
          {secondsLeft} {t('left')}
        </span>
      </div>
      <div className="flex gap-1.5">
        {Array.from({ length: DASHES }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 flex-1 rounded-xs bg-paint ${i < lit ? '' : 'opacity-25'}`}
          />
        ))}
      </div>
    </div>
  )
}
