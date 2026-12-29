import { line } from '@ds/content'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Button, buttonClass } from '../../../ui/Button'
import { SignPlate } from '../../../ui/SignPlate'
import { type DriveResult, useSim } from '../store'
import { followed } from './followed'
import { LIGHTS_LINES, NEXT_LINES, TURN_LINES } from './lines'
import { driveNotes, junctionNotes, lightsNotes, type Note, stopNotes } from './notes'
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

function NoteList({ notes }: { notes: Note[] }) {
  return notes.map((note) => (
    <li key={note.text} className="grid grid-cols-[1.25rem_1fr] leading-snug">
      <Mark good={note.good} />
      {note.text}
    </li>
  ))
}

type PlaceProps = { name: string; lineId: string; good: boolean; did: string; notes: Note[] }

/** One instruction: what the examiner said there, what the learner did, and how. */
function Place({ name, lineId, good, did, notes }: PlaceProps) {
  return (
    <li className="grid gap-2">
      <h2 className="text-xl font-bold">{name}</h2>
      <SignPlate kind="route" className="!py-3">
        <p className="text-xl leading-snug font-bold">
          <span className="sr-only">{t('examinerSaid')} </span>“{line(lineId).text}”
        </p>
      </SignPlate>
      <ul className="grid gap-1.5">
        <li className="grid grid-cols-[1.25rem_1fr] text-lg leading-snug font-semibold">
          <Mark good={good} />
          <span>
            <span className="sr-only">{t(good ? 'asAsked' : 'notAsked')} </span>
            {did}
          </span>
        </li>
        <NoteList notes={notes} />
      </ul>
    </li>
  )
}

export function Done({ result }: { result: DriveResult }) {
  const { asked, next, askedLights, assisted } = useSim()
  const heading = useRef<HTMLHeadingElement>(null)
  const did = followed(result, asked, next, askedLights)
  const count = Object.values(did).filter(Boolean).length as 0 | 1 | 2 | 3
  const { stop, lights } = result
  // Where the car drove itself, there is no driving to judge.
  const steered = (notes: Note[]) => (assisted ? [] : notes)

  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <Panel>
      <h1
        ref={heading}
        tabIndex={-1}
        className={`text-3xl leading-tight font-extrabold outline-none ${count === 3 ? 'text-route' : 'text-stop'}`}
      >
        {count === 3 && <span aria-hidden="true">✓ </span>}
        {t(`followed${count}`)}
      </h1>
      {assisted && <p className="leading-snug">{t('carDrove')}</p>}
      <ol className="grid gap-6">
        <Place
          name={t('atJunction')}
          lineId={TURN_LINES[asked]}
          good={did.turn}
          did={t(`youWent${result.took}`)}
          notes={steered(junctionNotes(result))}
        />
        <Place
          name={t(next === 'pull-up' ? 'atPullUp' : 'atRoad')}
          lineId={NEXT_LINES[next]}
          good={did.next}
          did={t(
            !stop ? 'droveOn' : next === 'continue' ? 'stoppedAnyway' : `pulledUp${stop.side}`,
          )}
          notes={steered(stop && next === 'pull-up' ? stopNotes(stop) : [])}
        />
        <Place
          name={t('atLights')}
          lineId={LIGHTS_LINES[askedLights]}
          good={did.lights}
          did={t(lights.took === 'ahead' ? 'wentahead' : `youWent${lights.took}`)}
          notes={steered(lightsNotes(lights))}
        />
      </ol>
      {!assisted && (
        <section aria-labelledby="drive-notes" className="grid gap-2">
          <h2 id="drive-notes" className="text-xl font-bold">
            {t('atDrive')}
          </h2>
          <ul className="grid gap-1.5">
            <NoteList notes={driveNotes(result)} />
          </ul>
        </section>
      )}
      {/* Down over the panel's own padding, or the notes would show again below the buttons. */}
      <div className="sticky -bottom-[max(1.25rem,env(safe-area-inset-bottom))] mt-auto -mb-[max(1.25rem,env(safe-area-inset-bottom))] flex shrink-0 flex-wrap gap-2 bg-overcast pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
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
