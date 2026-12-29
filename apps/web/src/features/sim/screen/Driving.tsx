import { line } from '@ds/content'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { playLine, stopLine } from '../../../audio/playLine'
import { Button, buttonClass } from '../../../ui/Button'
import { KeepFocus } from '../../../ui/KeepFocus'
import { SignPlate } from '../../../ui/SignPlate'
import type { Turn } from '../layout'
import { type Indicator, type Next, useSim } from '../store'
import { MOVE_OFF, NEXT_LINES, TURN_LINES } from './lines'
import { LIMIT_MPH } from './notes'
import { recordChoice } from './record'
import { t } from './strings'

/**
 * The driving keys must never press a button that was just used, so the keyboard goes back to the
 * road, which is the panel `KeepFocus` draws.
 */
const toRoad = (from: Element | null) =>
  from?.closest<HTMLElement>('[role="group"]')?.focus({ preventScroll: true })

function Arrow({ way, className = '' }: { way: Turn; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`${way === 'right' ? '-scale-x-100' : ''} ${className}`}
    >
      <path d="M11 3L2 12l9 9v-5h11V8H11z" fill="currentColor" />
    </svg>
  )
}

function Lamp({ way, indicator }: { way: Turn; indicator: Indicator }) {
  const on = indicator === way
  return (
    <span
      className={`grid size-9 place-items-center rounded-full ${on ? 'bg-route text-number motion-safe:animate-pulse' : 'text-kerb ring-2 ring-kerb/40 ring-inset'}`}
    >
      <Arrow way={way} className="size-5" />
    </span>
  )
}

/** Speed, the limit and the indicator, where a car keeps them: low down and to one side. */
function Dials() {
  const mph = useSim((state) => state.mph)
  const indicator = useSim((state) => state.indicator)
  const fast = mph > LIMIT_MPH
  return (
    <div className="pointer-events-auto flex flex-col gap-2 rounded-plate bg-paint px-3 py-2 shadow-[0_2px_8px_rgb(36_40_45/0.4)]">
      <div className="flex items-center gap-3">
        <span
          role="img"
          aria-label={t('limit')}
          className="grid size-12 place-items-center rounded-full border-[5px] border-stop bg-paint text-xl font-extrabold"
        >
          {LIMIT_MPH}
        </span>
        <p className={`min-w-20 leading-none ${fast ? 'text-stop' : ''}`}>
          <span className="sr-only">{t('speed')} </span>
          <span className="text-4xl font-extrabold tabular-nums">{mph}</span>{' '}
          <span className="font-semibold">{t('mph')}</span>
          <span className="block h-5 text-sm font-bold">{fast && t('tooFast')}</span>
        </p>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Lamp way="left" indicator={indicator} />
        <p className="text-center text-sm leading-tight font-semibold">
          {t('indicator')}
          <span className="block">{t(indicator)}</span>
        </p>
        <Lamp way="right" indicator={indicator} />
      </div>
    </div>
  )
}

/** Says what changed, for screen readers. The speed itself would never stop talking. */
function useNews() {
  const [news, setNews] = useState('')
  const indicator = useSim((state) => state.indicator)
  const fast = useSim((state) => state.mph > LIMIT_MPH)
  const lit = useRef(indicator)

  useEffect(() => {
    if (lit.current !== indicator) setNews(t(`indicator${indicator}`))
    lit.current = indicator
  }, [indicator])
  useEffect(() => {
    // Cleared afterwards, or a second time would be no change and would not be read out.
    setNews((news) => (fast ? t('overLimit') : news === t('overLimit') ? '' : news))
  }, [fast])
  return [news, setNews] as const
}

/** For the learner who lets the car drive. */
function Choices<T extends Turn | Next>({
  ways,
  picked,
  onPick,
}: {
  ways: readonly T[]
  picked: T | null
  onPick(way: T, button: Element): void
}) {
  return (
    <div className="flex w-full max-w-md justify-between gap-3 sm:mt-16">
      {picked ? (
        <p className="mx-auto rounded-plate bg-paint px-4 py-2 text-lg font-bold">
          {t(`chosen${picked}`)}
        </p>
      ) : (
        ways.map((way) => (
          <Button
            key={way}
            className={`on-green pointer-events-auto flex-1 !text-xl !font-bold ring-2 ring-paint ring-inset ${way === 'right' ? 'flex-row-reverse' : ''}`}
            onClick={(event) => onPick(way, event.currentTarget)}
          >
            {(way === 'left' || way === 'right') && <Arrow way={way} className="size-7" />}
            {t(`go${way}`)}
          </Button>
        ))
      )}
    </div>
  )
}

export function Driving() {
  const { asked, next, assisted, picked, pickedNext, stage } = useSim()
  const [shown, setShown] = useState(false)
  const [news, setNews] = useNews()
  const top = useRef<HTMLDivElement>(null)
  const lineId =
    stage === 'move-off' ? MOVE_OFF : stage === 'turn' ? TURN_LINES[asked] : NEXT_LINES[next]

  useEffect(() => toRoad(top.current), [])

  useEffect(() => {
    let live = true
    // Announced after the examiner has finished, so a screen reader does not talk over them.
    void playLine(lineId).then(() => {
      const state = useSim.getState()
      if (!live || !state.assisted) return
      if (state.stage === 'turn' && !state.picked) setNews(t('chooseNow'))
      if (state.stage === 'next' && !state.pickedNext) setNews(t('chooseNext'))
    })
    return () => {
      live = false
      stopLine()
    }
  }, [lineId, setNews])

  useEffect(() => {
    if (shown) useSim.setState(({ read }) => ({ read: [...read, stage] }))
  }, [shown, stage])

  function choose(way: Turn | Next, correct: boolean, button: Element) {
    toRoad(button)
    recordChoice(lineId, correct, !useSim.getState().read.includes(stage))
    setNews(t(`chosen${way}`))
  }

  return (
    <KeepFocus label={t('driving')} className="pointer-events-none absolute inset-0">
      <div
        ref={top}
        className="absolute inset-x-0 top-0 flex flex-col items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        <h1 className="sr-only">{t('title')}</h1>
        <Link
          to="/"
          className={`${buttonClass('plain')} pointer-events-auto !min-h-11 self-start !text-base`}
        >
          {t('leave')}
        </Link>
        <div aria-live="polite" className="w-full max-w-md sm:absolute sm:top-3 sm:w-[28rem]">
          {shown && (
            <SignPlate className="text-center text-xl leading-snug">
              <p>{line(lineId).text}</p>
            </SignPlate>
          )}
        </div>
        {assisted && stage === 'turn' && (
          <Choices
            ways={['left', 'right']}
            picked={picked}
            onPick={(way, button) => {
              useSim.setState({ picked: way })
              choose(way, way === asked, button)
            }}
          />
        )}
        {assisted && stage === 'next' && (
          <Choices
            ways={['pull-up', 'continue']}
            picked={pickedNext}
            onPick={(way, button) => {
              useSim.setState({ pickedNext: way })
              choose(way, way === next, button)
            }}
          />
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Dials />
        <div className="flex flex-col gap-2">
          <Button
            tone="plain"
            className="pointer-events-auto"
            onClick={(event) => {
              toRoad(event.currentTarget)
              void playLine(lineId)
            }}
          >
            {t('listen')}
          </Button>
          <Button
            tone="plain"
            className="pointer-events-auto"
            onClick={(event) => {
              toRoad(event.currentTarget)
              setShown(!shown)
            }}
          >
            {t(shown ? 'hideWords' : 'showWords')}
          </Button>
        </div>
      </div>

      <p role="status" className="sr-only">
        {news}
      </p>
    </KeepFocus>
  )
}
