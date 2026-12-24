import { scenes } from '@ds/content'
import type { DriveMode, Scene } from '@ds/contracts'
import { Link } from 'react-router'
import { Button } from '../../ui/Button'
import { useLocale } from '../../ui/locale'
import { LPlate } from './hud/LPlate'
import type { SavedRun } from './saved'
import { useStrings } from './strings'

type Props = {
  /** The mode chosen on the home screen, or null to offer both. */
  mode: DriveMode | null
  saved: SavedRun | null
  onResume(): void
  onStart(mode: DriveMode): void
  onPractise(scene: Scene): void
}

/** Before the test: what it is, how to take it, and where the learner stopped last time. */
export function StartSheet({ mode, saved, onResume, onStart, onPractise }: Props) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const count = (value: number) => value.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-GB')
  const savedScene =
    saved && scenes.find(({ id }) => id === saved.run.sceneIds[saved.run.sceneIndex])

  return (
    <div className="mx-auto grid max-w-xl gap-8 px-5 py-6 text-lg">
      <header className="grid gap-2">
        <Link to="/" className="w-fit py-2 text-base font-semibold underline underline-offset-4">
          {t('home')}
        </Link>
        <h1 className="text-3xl font-bold">{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>

      {savedScene && (
        <Button className="w-full" onClick={onResume}>
          {t('resume')}: {t('scene')} {count(savedScene.number)} {t('of')} {count(scenes.length)}
        </Button>
      )}

      {mode !== 'learning' && (
        <section className="grid gap-3">
          <p>{t('testAbout')}</p>
          <Button tone={savedScene ? 'plain' : 'main'} onClick={() => onStart('test')}>
            {t('test')}
          </Button>
        </section>
      )}

      {mode !== 'test' && (
        <section className="grid gap-3">
          <div className="flex items-center gap-3">
            <LPlate label={t('learnerPlate')} />
            <p>{t('learnAbout')}</p>
          </div>
          <Button tone={savedScene ? 'plain' : 'main'} onClick={() => onStart('learning')}>
            {t('learn')}
          </Button>
          <h2 className="mt-4 text-xl font-bold">{t('practise')}</h2>
          <ol className="divide-y divide-kerb/40 border-y border-kerb/40">
            {scenes.map((scene) => (
              <li key={scene.id}>
                <button
                  type="button"
                  onClick={() => onPractise(scene)}
                  className="flex min-h-14 w-full items-center gap-4 py-2 text-start hover:bg-paint"
                >
                  <span className="w-8 shrink-0 text-center font-bold text-route">
                    {count(scene.number)}
                  </span>
                  <span className="grid leading-snug">
                    <span lang="en-GB" className="font-semibold">
                      <bdi dir="ltr">{scene.title}</bdi>
                    </span>
                    <span lang="fa" className="text-base">
                      <bdi>{scene.titleFa}</bdi>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
