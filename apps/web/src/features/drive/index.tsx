import { safetyQuestions, scenes } from '@ds/content'
import type { DriveMode, Scene } from '@ds/contracts'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../ui/Button'
import { useTitle } from '../../ui/useTitle'
import { CarBoundary } from './CarBoundary'
import { type Run, startRun } from './engine/run'
import { SceneDone } from './SceneDone'
import { StartSheet } from './StartSheet'
import { askedQuestions, savedRun } from './saved'
import { t } from './strings'
import { useVr } from './vr/useVr'

// The start screen shows no 3D. It appears first, and three.js loads while the learner reads it.
const loadPlay = () => import('./Play')
const Play = lazy(async () => ({ default: (await loadPlay()).Play }))

type Screen =
  | { name: 'start' }
  | { name: 'play'; key: number; mode: DriveMode; run: Run; practised: Scene | null }
  | { name: 'done'; scene: Scene }

let plays = 0
const play = (mode: DriveMode, run: Run, practised: Scene | null = null): Screen => ({
  name: 'play',
  key: ++plays,
  mode,
  run,
  practised,
})

export default function Drive() {
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const vr = useVr()
  useTitle(t('title'))
  useEffect(() => {
    // Without a connection this fails quietly here, and with a message once the test is opened.
    loadPlay().catch(() => {})
  }, [])
  const [screen, setScreen] = useState<Screen>({ name: 'start' })

  const practise = (scene: Scene) =>
    setScreen(play('learning', startRun([scene], askedQuestions()), scene))
  const practised = screen.name === 'play' ? screen.practised : null
  const finish = useCallback(() => {
    if (practised) setScreen({ name: 'done', scene: practised })
    else navigate('/report')
  }, [practised, navigate])

  if (screen.name === 'play')
    return (
      <CarBoundary
        fallback={(retry) => (
          <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-5 p-6 text-lg">
            <p>{t('broken')}</p>
            <Button onClick={retry}>{t('retry')}</Button>
          </main>
        )}
      >
        <main>
          <Suspense fallback={<p className="p-6 text-center text-lg">{t('loading')}</p>}>
            <Play
              key={screen.key}
              mode={screen.mode}
              start={screen.run}
              practice={screen.practised !== null}
              vr={vr}
              onLeave={() => setScreen({ name: 'start' })}
              onFinished={finish}
            />
          </Suspense>
        </main>
      </CarBoundary>
    )

  if (screen.name === 'done')
    return (
      <main>
        <SceneDone
          scene={screen.scene}
          next={scenes[scenes.indexOf(screen.scene) + 1] ?? null}
          onPractise={practise}
          onAllScenes={() => setScreen({ name: 'start' })}
        />
      </main>
    )

  const wanted = search.get('mode')
  const saved = savedRun({ scenes, questions: safetyQuestions })
  return (
    <main>
      <StartSheet
        hasVr={vr !== null}
        mode={wanted === 'test' || wanted === 'learning' ? wanted : null}
        saved={saved}
        onResume={() => saved && setScreen(play(saved.mode, saved.run))}
        onStart={(mode) => {
          const test = { id: String(Date.now()), mode }
          setScreen(play(mode, startRun(scenes, askedQuestions(), test)))
        }}
        onPractise={practise}
      />
    </main>
  )
}
