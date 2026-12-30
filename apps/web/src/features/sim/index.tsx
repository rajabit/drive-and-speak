import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useTitle } from '../../ui/useTitle'
import { Broken } from './screen/Broken'
import { Done } from './screen/Done'
import { Driving } from './screen/Driving'
import { followed } from './screen/followed'
import { BAY_LINES, exitLine, LIGHTS_LINES, NEXT_LINES, TURN_LINES } from './screen/lines'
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
  useState(() => useSim.setState({ phase: 'start', ready: false, result: null, round: null }))
  // Only these: the speed changes all the time, and the road is part of this screen.
  const { phase, result, drive } = useSim(
    useShallow(({ phase, result, drive }) => ({ phase, result, drive })),
  )
  const [failed, setFailed] = useState(false)
  const recorded = useRef(0)

  // An assisted drive is recorded as the learner chooses; this is for one they steered.
  useEffect(() => {
    const { assisted, asked, next, askedLights, askedExit, askedBay, read } = useSim.getState()
    if (phase !== 'done' || !result || assisted || recorded.current === drive) return
    recorded.current = drive
    const did = followed(result, asked, next, askedLights, askedExit, askedBay)
    recordChoice(TURN_LINES[asked], did.turn, !read.includes('turn'))
    recordChoice(NEXT_LINES[next], did.next, !read.includes('next'))
    recordChoice(LIGHTS_LINES[askedLights], did.lights, !read.includes('lights'))
    recordChoice(exitLine(askedExit), did.roundabout, !read.includes('roundabout'))
    // Somebody who never got there never heard this instruction.
    if (result.centre) recordChoice(BAY_LINES[askedBay], did.centre, !read.includes('centre'))
  }, [phase, result, drive])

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
      {!failed && phase === 'driving' && <Driving key={drive} />}
      {!failed && phase === 'done' && result && <Done result={result} />}
    </main>
  )
}
