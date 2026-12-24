import { type ReactNode, useRef } from 'react'
import { Button } from '../ui/Button'
import { defineStrings, useLocale } from '../ui/locale'
import { ConsentReminder, ConsentRequest, useConsent } from './consent'
import { Warning } from './marks'
import type { Problem, ScoredRecording } from './useScoredRecording'

const useStrings = defineStrings({
  done: { fa: 'تمام شد', en: 'Done' },
  cancel: { fa: 'لغو', en: 'Cancel' },
  asking: {
    fa: 'مرورگر برای میکروفون اجازه می‌خواهد. اجازه بدهید تا ضبط شروع شود.',
    en: 'Your browser is asking to use the microphone. Allow it to start recording.',
  },
  recording: { fa: 'در حال ضبط. صحبت کنید.', en: 'Recording. Speak now.' },
  hurry: { fa: 'وقت ضبط رو به پایان است.', en: 'Recording is about to stop.' },
  left: { fa: 'ثانیه مانده', en: 'seconds left' },
  scoring: { fa: 'در حال بررسی صدای شما…', en: 'Checking your recording…' },
})

/** What went wrong and what to do about it. */
const useProblems = defineStrings<Problem>({
  blocked: {
    fa: 'این صفحه اجازه استفاده از میکروفون را ندارد. در تنظیمات سایت، کنار نشانی صفحه، میکروفون را مجاز کنید و دوباره امتحان کنید.',
    en: 'This page may not use your microphone. Allow it in the site settings next to the page address, then try again.',
  },
  'no-microphone': {
    fa: 'میکروفون در دسترس نیست. اگر برنامه دیگری از آن استفاده می‌کند، آن را ببندید؛ یا یک میکروفون وصل کنید و دوباره امتحان کنید.',
    en: 'No microphone is available. Close any other app that is using it, or plug one in, then try again.',
  },
  'nothing-heard': {
    fa: 'صدایی شنیده نشد. به میکروفون نزدیک‌تر شوید و دوباره امتحان کنید.',
    en: "We didn't hear anything. Move closer to the microphone and try again.",
  },
  offline: {
    fa: 'ارتباط با سرور برقرار نشد. اینترنتتان را بررسی کنید و دوباره امتحان کنید.',
    en: "We couldn't reach the server. Check your internet connection and try again.",
  },
  'visitor-limit': {
    fa: 'تمرین‌های ضبطیِ امروزتان تمام شد. فردا دوباره می‌توانید ضبط کنید؛ تا آن موقع گوش کنید و با صدای بلند تکرار کنید.',
    en: "You have used all of today's recordings. You can record again tomorrow. Until then, listen and repeat aloud.",
  },
  'daily-budget': {
    fa: 'امروز ظرفیت نمره دادن برای همه پر شده است. فردا دوباره امتحان کنید؛ بقیه تمرین‌ها کار می‌کنند.',
    en: 'Scoring is full for everyone today. Try again tomorrow. The other exercises still work.',
  },
  'provider-failed': {
    fa: 'سرویس نمره‌دهی جواب نداد. کمی صبر کنید و دوباره امتحان کنید.',
    en: "The scoring service didn't answer. Wait a moment, then try again.",
  },
  'no-session': {
    fa: 'ارتباط شما با سرور قطع شده است. صفحه را دوباره باز کنید و ادامه دهید.',
    en: 'Your visit has timed out. Reload the page to carry on.',
  },
  'bad-request': {
    fa: 'صدای ضبط‌شده خوانده نشد. دوباره ضبط کنید.',
    en: "We couldn't read that recording. Please record it again.",
  },
  'unknown-id': {
    fa: 'این تمرین فعلاً نمره داده نمی‌شود. سراغ تمرین بعدی بروید.',
    en: "This exercise can't be scored right now. Go on to the next one.",
  },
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
  const t = useStrings()
  const problems = useProblems()
  const consented = useConsent((state) => state.given)
  const button = useRef<HTMLButtonElement>(null)
  const { phase, problem, secondsLeft } = speech
  const recording = phase === 'recording'
  const busy = phase === 'asking' || phase === 'scoring'
  const focusButton = () => requestAnimationFrame(() => button.current?.focus())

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
        {phase === 'idle' && problem && (
          <p className="flex gap-2 rounded-plate bg-paint p-4">
            <Warning />
            {problems(problem)}
          </p>
        )}
        {phase === 'idle' && speech.result && children}
      </output>
      {!(once && speech.result) && (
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
      {consented && phase === 'idle' && <ConsentReminder />}
    </div>
  )
}

/** Road markings that fill up with the voice. Screen readers get the status text instead. */
function Meter({ level, secondsLeft }: { level: number; secondsLeft: number }) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const lit = Math.round(level * DASHES)
  return (
    <div aria-hidden="true" className="grid gap-2 rounded-plate bg-tarmac p-4 text-paint">
      <div className="flex items-center justify-between gap-3">
        <span className="size-4 rounded-full bg-stop ring-2 ring-paint" />
        <span className="tabular-nums">
          {secondsLeft.toLocaleString(locale)} {t('left')}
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
