import { line } from '@ds/content'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Button, buttonClass } from '../../../ui/Button'
import { SignPlate } from '../../../ui/SignPlate'
import { type DriveResult, useSim } from '../store'
import { followed } from './followed'
import { NEXT_LINES, TURN_LINES } from './lines'
import { drivingNotes, stopNotes } from './notes'
import { Panel } from './Panel'
import { startNew } from './startNew'
import { t } from './strings'

function Mark({ good }: { good: boolean }) {
  return (
    <span aria-hidden="true" className={`font-bold ${good ? 'text-route' : 'text-stop'}`}>
      {good ? '✓' : '!'}
    </span>
  )
}

function Instruction({ lineId, good, did }: { lineId: string; good: boolean; did: string }) {
  return (
    <li className="grid gap-2">
      <SignPlate kind="route">
        <p className="text-base font-normal">{t('examinerSaid')}</p>
        <p className="text-2xl leading-snug font-bold">{line(lineId).text}</p>
      </SignPlate>
      <p className="grid grid-cols-[1.25rem_1fr] text-lg leading-snug">
        <Mark good={good} />
        <span>
          <span className="sr-only">{t(good ? 'asAsked' : 'notAsked')} </span>
          {did}
        </span>
      </p>
    </li>
  )
}

export function Done({ result }: { result: DriveResult }) {
  const asked = useSim((state) => state.asked)
  const assisted = useSim((state) => state.assisted)
  const heading = useRef<HTMLHeadingElement>(null)
  const next = useSim((state) => state.next)
  const did = followed(result, asked, next)
  const count = did.turn && did.next ? 2 : did.turn || did.next ? 1 : 0
  const { stop } = result
  const notes = drivingNotes(result)
  if (stop && next === 'pull-up') notes.push(...stopNotes(stop))

  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <Panel>
      <h1
        ref={heading}
        tabIndex={-1}
        className={`text-3xl leading-tight font-extrabold outline-none ${count === 2 ? 'text-route' : 'text-stop'}`}
      >
        {count === 2 && <span aria-hidden="true">✓ </span>}
        {t(`followed${count}`)}
      </h1>
      <ol className="grid gap-4">
        <Instruction lineId={TURN_LINES[asked]} good={did.turn} did={t(`youWent${result.took}`)} />
        <Instruction
          lineId={NEXT_LINES[next]}
          good={did.next}
          did={t(
            !stop ? 'droveOn' : next === 'continue' ? 'stoppedAnyway' : `pulledUp${stop.side}`,
          )}
        />
      </ol>
      {assisted ? (
        <p className="leading-snug">{t('carDrove')}</p>
      ) : (
        <section aria-labelledby="drive-notes">
          <h2 id="drive-notes" className="mb-2 text-xl font-bold">
            {t('notes')}
          </h2>
          <ul className="grid gap-2">
            {notes.map((note) => (
              <li key={note.text} className="grid grid-cols-[1.25rem_1fr] leading-snug">
                <Mark good={note.good} />
                {note.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="sticky bottom-0 mt-auto flex flex-wrap gap-2 bg-overcast py-1">
        <Button className="grow" onClick={() => startNew(assisted)}>
          {t('again')}
        </Button>
        <Link to="/" className={buttonClass('plain')}>
          {t('home')}
        </Link>
      </div>
    </Panel>
  )
}
