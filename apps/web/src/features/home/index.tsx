import { scenes } from '@ds/content'
import { Link } from 'react-router'
import { useProgress } from '../../progress/store'
import { buttonClass } from '../../ui/Button'
import { LPlate } from '../../ui/LPlate'
import { SignPlate } from '../../ui/SignPlate'
import { useTitle } from '../../ui/useTitle'
import { AccountLine } from './AccountLine'
import { nextStop, type Stop } from './next'
import { t } from './strings'

const STOPS: Stop[] = ['explore', 'quiz', 'drive']
const LAST = { explore: 'lastExplore', quiz: 'lastQuiz', drive: 'lastDrive' } as const

function Actions({ stop, onSign }: { stop: Stop; onSign: boolean }) {
  // On the green sign the main button turns white to stay visible.
  const main = onSign ? `${buttonClass('plain')} !ring-paint` : buttonClass('plain')
  if (stop !== 'drive')
    return (
      <Link to={`/${stop}`} className={`${main} self-start`}>
        {t(`${stop}Go`)}
      </Link>
    )
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {(['learning', 'test'] as const).map((mode) => (
        <Link
          key={mode}
          to={`/drive?mode=${mode}`}
          className={`${main} !justify-start !text-start`}
        >
          {mode === 'learning' && <LPlate />}
          <span className="grid">
            {t(mode)}
            <span className="text-sm font-normal">{t(`${mode}Note`)}</span>
          </span>
        </Link>
      ))}
    </div>
  )
}

/** Three places along one road; the learner's next one is on the sign. */
export default function Home() {
  useTitle()
  const { events: all, loaded } = useProgress()
  // The trial road is not a stop on the way to the test, so it does not move the sign.
  const events = all.filter((event) => event.sceneId !== 'road')
  const next = nextStop(events)
  const last = events.at(-1)
  const scene = last?.source === 'drive' ? scenes.find((s) => s.id === last.sceneId) : undefined

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6">
      <header>
        <h1 className="text-3xl font-extrabold text-route sm:text-4xl">Drive &amp; Speak</h1>
        <p className="text-kerb">{t('tagline')}</p>
      </header>

      <main className="mt-5 flex grow flex-col">
        <section aria-label={t('xr')} className="mb-3 grid gap-2 sm:grid-cols-2">
          {(['ar', 'vr'] as const).map((kind) => (
            <Link
              key={kind}
              to={kind === 'ar' ? '/explore?ar' : '/drive?mode=learning'}
              className={`${buttonClass('plain')} !justify-start !text-start`}
            >
              <span className="grid">
                {t(kind)}
                <span className="text-sm font-normal">{t(`${kind}Note`)}</span>
              </span>
            </Link>
          ))}
        </section>
        {/* Held back until saved progress is read, so the sign does not jump. */}
        <ol className={`relative ${loaded ? '' : 'invisible'}`}>
          {STOPS.map((stop) => {
            const current = stop === next
            return (
              <li key={stop} className="grid grid-cols-[2.5rem_1fr] gap-x-3">
                <div aria-hidden="true" className="road relative">
                  <span
                    className={`absolute start-1/2 top-4 -translate-x-1/2 rounded-full border-4 ${current ? 'size-8 border-paint bg-route' : 'size-5 border-tarmac bg-paint'}`}
                  />
                </div>
                <div className="py-3">
                  {current ? (
                    <SignPlate kind="route" className="!p-5">
                      <div className="flex flex-col gap-3">
                        <p className="text-base font-normal">
                          {!last
                            ? t('here')
                            : scene
                              ? `${t('lastScene')} ${scene.title}`
                              : t(LAST[last.source])}
                        </p>
                        <h2 className="text-3xl leading-snug font-bold">{t(stop)}</h2>
                        <p className="font-normal">{t(`${stop}Note`)}</p>
                        <Actions stop={stop} onSign />
                      </div>
                    </SignPlate>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <h2 className="text-xl font-bold">{t(stop)}</h2>
                      <p>{t(`${stop}Note`)}</p>
                      <Actions stop={stop} onSign={false} />
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
        <Link to="/road" className={`${buttonClass('plain')} mt-2 !justify-start !text-start`}>
          <span className="grid">
            {t('road')}
            <span className="text-sm font-normal">{t('roadNote')}</span>
          </span>
        </Link>
        {all.length > 0 && (
          <Link
            to="/report"
            className="mt-4 inline-flex min-h-11 items-center self-start font-semibold text-motorway underline underline-offset-4"
          >
            {t('report')}
          </Link>
        )}
        {/* Last, so that nothing moves when the answer about the account arrives. */}
        <AccountLine />
      </main>
    </div>
  )
}
