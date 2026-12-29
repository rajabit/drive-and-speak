import { line } from '@ds/content'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Button, buttonClass } from '../../../ui/Button'
import { SignPlate } from '../../../ui/SignPlate'
import { type DriveResult, startDrive, useSim } from '../store'
import { TURN_LINES } from './lines'
import { drivingNotes } from './notes'
import { Panel } from './Panel'
import { randomTurn } from './randomTurn'
import { t } from './strings'

function Mark({ good }: { good: boolean }) {
  return (
    <span aria-hidden="true" className={`font-bold ${good ? 'text-route' : 'text-stop'}`}>
      {good ? '✓' : '!'}
    </span>
  )
}

export function Done({ result }: { result: DriveResult }) {
  const asked = useSim((state) => state.asked)
  const assisted = useSim((state) => state.assisted)
  const heading = useRef<HTMLHeadingElement>(null)
  const right = result.took === asked

  useEffect(() => heading.current?.focus({ preventScroll: true }), [])

  return (
    <Panel>
      <h1
        ref={heading}
        tabIndex={-1}
        className={`text-3xl leading-tight font-extrabold outline-none ${right ? 'text-route' : 'text-stop'}`}
      >
        <span aria-hidden="true">{right ? '✓ ' : '✗ '}</span>
        {t(right ? 'rightWay' : 'wrongWay')}
      </h1>
      <SignPlate kind="route">
        <p className="text-base font-normal">{t('examinerSaid')}</p>
        <p className="text-2xl leading-snug font-bold">{line(TURN_LINES[asked]).text}</p>
      </SignPlate>
      <p className="text-lg">{t(`youWent${result.took}`)}</p>
      {assisted ? (
        <p className="leading-snug">{t('carDrove')}</p>
      ) : (
        <section aria-labelledby="drive-notes">
          <h2 id="drive-notes" className="mb-2 text-xl font-bold">
            {t('notes')}
          </h2>
          <ul className="grid gap-2">
            {drivingNotes(result).map((note) => (
              <li key={note.text} className="grid grid-cols-[1.25rem_1fr] leading-snug">
                <Mark good={note.good} />
                {note.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="sticky bottom-0 mt-auto flex flex-wrap gap-2 bg-overcast py-1">
        <Button className="grow" onClick={() => startDrive(randomTurn(), assisted)}>
          {t('again')}
        </Button>
        <Link to="/" className={buttonClass('plain')}>
          {t('home')}
        </Link>
      </div>
    </Panel>
  )
}
