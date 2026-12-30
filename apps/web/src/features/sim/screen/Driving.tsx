import { line } from '@ds/content'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useShallow } from 'zustand/react/shallow'
import { playLine, stopLine } from '../../../audio/playLine'
import { Button, buttonClass } from '../../../ui/Button'
import { KeepFocus } from '../../../ui/KeepFocus'
import { SignPlate } from '../../../ui/SignPlate'
import type { Turn } from '../layout'
import { type Indicator, type Next, type Signal, type Stage, useSim, type Way } from '../store'
import { BAY_LINES, exitLine, LIGHTS_LINES, MOVE_OFF, NEXT_LINES, TURN_LINES } from './lines'
import { LIMIT_MPH } from './notes'
import { recordChoice } from './record'
import { t } from './strings'

/**
 * The driving keys must never press a button that was just used, so the keyboard goes back to the
 * road, which is the panel `KeepFocus` draws.
 */
const toRoad = (from: Element | null) =>
  from?.closest<HTMLElement>('[role="group"]')?.focus({ preventScroll: true })

/** The drawing points left; the other ways are turned from it. */
const POINTING: Record<Way, string> = { left: '', ahead: 'rotate-90', right: '-scale-x-100' }

function Arrow({ way, className = '' }: { way: Way; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${POINTING[way]} ${className}`}>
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

const LAMPS = [
  { colour: 'fill-stop', lit: ['red', 'red-amber'] },
  { colour: 'fill-[#ffb000]', lit: ['amber', 'red-amber'] },
  { colour: 'fill-[#2fd07a]', lit: ['green'] },
]

/** The light in words, for anyone who cannot tell its colours apart. */
function LightSign({ signal }: { signal: Signal }) {
  return (
    // Hidden from screen readers, which get each change as a sentence instead.
    <div
      aria-hidden="true"
      className="flex items-center gap-2 rounded-plate bg-paint px-3 py-2 shadow-[0_2px_8px_rgb(36_40_45/0.4)]"
    >
      <svg viewBox="0 0 16 40" aria-hidden="true" className="h-12 w-auto shrink-0">
        <rect width="16" height="40" rx="4" className="fill-tarmac" />
        {LAMPS.map(({ colour, lit }, index) => (
          <circle
            key={colour}
            cx="8"
            cy={8 + index * 12}
            r="4.5"
            className={lit.includes(signal) ? colour : 'fill-kerb'}
          />
        ))}
      </svg>
      <p className="text-sm leading-tight font-semibold">
        {t('light')}
        <span className="block text-xl font-extrabold">{t(`signal${signal}`)}</span>
      </p>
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

/** The roundabout is asked for by number, but chosen by the way it goes. */
const EXIT_WAYS = { left: 1, ahead: 2, right: 3 } as const

type Choice = Way | Next | `park-${Turn}`

const ARROWS: Partial<Record<Choice, Way>> = {
  left: 'left',
  ahead: 'ahead',
  right: 'right',
  'park-left': 'left',
  'park-right': 'right',
}

/** For the learner who lets the car drive. */
function Choices<T extends Choice>({
  ways,
  picked,
  onPick,
}: {
  ways: readonly T[]
  picked: T | null
  onPick(way: T, button: Element): void
}) {
  // Three do not fit side by side on a phone unless each arrow sits above its words.
  const three = ways.length === 3
  // Nor do two with long words.
  const stacked = three || ways.some((way) => way.startsWith('park-'))
  return (
    <div className={`flex w-full max-w-md justify-between sm:mt-16 ${three ? 'gap-2' : 'gap-3'}`}>
      {picked ? (
        <p className="mx-auto rounded-plate bg-paint px-4 py-2 text-lg font-bold">
          {t(`chosen${picked}`)}
        </p>
      ) : (
        ways.map((way) => {
          const arrow = ARROWS[way]
          return (
            <Button
              key={way}
              className={`on-green pointer-events-auto flex-1 !font-bold ring-2 ring-paint ring-inset ${stacked ? 'basis-0 flex-col !gap-1 !px-2' : `!text-xl ${arrow === 'right' ? 'flex-row-reverse' : ''}`}`}
              onClick={(event) => onPick(way, event.currentTarget)}
            >
              {arrow && <Arrow way={arrow} className="size-7 shrink-0" />}
              {t(`go${way}`)}
            </Button>
          )
        })
      )}
    </div>
  )
}

export function Driving() {
  // Without the speed, which changes all the time and has its own small part of the screen.
  const {
    asked,
    next,
    askedLights,
    askedExit,
    askedBay,
    assisted,
    picked,
    pickedNext,
    pickedLights,
    pickedExit,
    pickedBay,
    stage,
  } = useSim(
    useShallow((state) => ({
      asked: state.asked,
      next: state.next,
      askedLights: state.askedLights,
      askedExit: state.askedExit,
      askedBay: state.askedBay,
      assisted: state.assisted,
      picked: state.picked,
      pickedNext: state.pickedNext,
      pickedLights: state.pickedLights,
      pickedExit: state.pickedExit,
      pickedBay: state.pickedBay,
      stage: state.stage,
    })),
  )
  const signal = useSim((state) => state.signals.x)
  const [shown, setShown] = useState(false)
  // The last stage whose line has been said.
  const [heard, setHeard] = useState<Stage | null>(null)
  const [news, setNews] = useNews()
  const top = useRef<HTMLDivElement>(null)
  const lineId = {
    'move-off': MOVE_OFF,
    turn: TURN_LINES[asked],
    next: NEXT_LINES[next],
    'move-on': MOVE_OFF,
    lights: LIGHTS_LINES[askedLights],
    roundabout: exitLine(askedExit),
    centre: BAY_LINES[askedBay],
  }[stage]

  useEffect(() => toRoad(top.current), [])

  useEffect(() => {
    let live = true
    // Announced after the examiner has finished, so a screen reader does not talk over them.
    void playLine(lineId).then(() => {
      if (!live) return
      setHeard(stage)
      const state = useSim.getState()
      if (!state.assisted) {
        if (stage === 'centre') setNews(t('parkHelp'))
        return
      }
      if (stage === 'turn' && !state.picked) setNews(t('chooseNow'))
      if (stage === 'next' && !state.pickedNext) setNews(t('chooseNext'))
      if (stage === 'lights' && !state.pickedLights) setNews(t('chooseLights'))
      if (stage === 'roundabout' && !state.pickedExit) setNews(t('chooseRoundabout'))
      if (stage === 'centre' && !state.pickedBay) setNews(t('chooseBay'))
    })
    return () => {
      live = false
      stopLine()
    }
  }, [stage, lineId, setNews])

  useEffect(() => {
    if (shown) useSim.setState(({ read }) => ({ read: [...read, stage] }))
  }, [shown, stage])

  function choose(way: Choice, correct: boolean, button: Element) {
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
        {assisted && stage === 'lights' && (
          <Choices
            ways={['left', 'ahead', 'right']}
            picked={pickedLights}
            onPick={(way, button) => {
              useSim.setState({ pickedLights: way })
              choose(way, way === askedLights, button)
            }}
          />
        )}
        {assisted && stage === 'roundabout' && (
          <Choices
            ways={['left', 'ahead', 'right']}
            picked={
              (['left', 'ahead', 'right'] as const).find((way) => EXIT_WAYS[way] === pickedExit) ??
              null
            }
            onPick={(way, button) => {
              useSim.setState({ pickedExit: EXIT_WAYS[way] })
              choose(way, EXIT_WAYS[way] === askedExit, button)
            }}
          />
        )}
        {assisted && stage === 'centre' && (
          <Choices
            ways={['park-left', 'park-right']}
            picked={pickedBay && (`park-${pickedBay}` as const)}
            onPick={(way, button) => {
              const side = way === 'park-left' ? 'left' : 'right'
              useSim.setState({ pickedBay: side })
              choose(way, side === askedBay, button)
            }}
          />
        )}
        {/* Up here with the other signs, so that it never covers the bays. */}
        {!assisted && stage === 'centre' && (
          <p className="max-w-xs rounded-plate bg-paint px-4 py-2 text-center leading-snug font-semibold shadow-[0_2px_8px_rgb(36_40_45/0.4)] sm:mt-16">
            {t('parkHelp')}
          </p>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-end">
          {stage === 'lights' && <LightSign signal={signal} />}
          <Dials />
        </div>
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
      {/* Its own region, so a light changing does not wipe the other news. It starts after the
          examiner has finished, so as not to talk over them. */}
      <p role="status" className="sr-only">
        {stage === 'lights' && heard === 'lights' && t(`lights${signal}`)}
      </p>
    </KeepFocus>
  )
}
