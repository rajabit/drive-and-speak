import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useTitle } from '../../ui/useTitle'
import { Broken } from './screen/Broken'
import { Done } from './screen/Done'
import { Driving } from './screen/Driving'
import { RoadBoundary } from './screen/RoadBoundary'
import { recordChoice } from './screen/record'
import { Start } from './screen/Start'
import { t } from './screen/strings'
import { useSim } from './store'

// The street is heavy: it arrives while the learner reads the start screen.
const SimCanvas = lazy(() =>
  import('./drive/SimCanvas').then((module) => ({ default: module.SimCanvas })),
)

export default function Sim() {
  useTitle(t('title'))
  // The store outlives this screen. Cleared before the street mounts, so nothing old shows.
  useState(() => useSim.setState({ phase: 'start', ready: false, result: null }))
  const { phase, result, drive, assisted, asked } = useSim()
  const [failed, setFailed] = useState(false)
  /** The drive on which the words were shown, so that answer is not counted as listening. */
  const read = useRef(0)
  const recorded = useRef(0)
  const onShowWords = useCallback(() => {
    read.current = useSim.getState().drive
  }, [])

  // An assisted drive is recorded as the learner chooses; this is for one they steered.
  useEffect(() => {
    if (phase !== 'done' || !result || assisted || recorded.current === drive) return
    recorded.current = drive
    recordChoice(asked, result.took, read.current !== drive)
  }, [phase, result, assisted, asked, drive])

  return (
    <main className="relative h-dvh overflow-hidden">
      <div className="absolute inset-0 touch-none">
        <RoadBoundary onFail={() => setFailed(true)}>
          <Suspense fallback={null}>
            <SimCanvas label={t('road')} />
          </Suspense>
        </RoadBoundary>
      </div>
      {failed && <Broken />}
      {!failed && phase === 'start' && <Start />}
      {!failed && phase === 'driving' && <Driving key={drive} onShowWords={onShowWords} />}
      {!failed && phase === 'done' && result && <Done result={result} />}
    </main>
  )
}
