import { vocabularyByPart } from '@ds/content'
import { type PartId, partSpec } from '@ds/contracts'
import { Canvas } from '@react-three/fiber'
import { Component, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { type Group, NeutralToneMapping } from 'three'
import { playLine, stopLine } from '../../audio/playLine'
import type { Car } from '../../car/Car'
import { CarModel } from '../../car/CarModel'
import { Button } from '../../ui/Button'
import { LPlate } from '../../ui/LPlate'
import { useTitle } from '../../ui/useTitle'
import { ArHelp } from '../../xr/ArHelp'
import { ArOverlay, ArProblemNote } from '../../xr/ArOverlay'
import { useArEngine } from '../../xr/engine'
import { updateAr, useAr } from '../../xr/state'
import { useArSupport } from '../../xr/support'
import { CameraRig, type Shot, type View } from './CameraRig'
import { PartCard } from './PartCard'
import { PartsList } from './PartsList'
import { CarShadow, Daylight, Surroundings } from './Stage'
import { t } from './strings'
import { useInset } from './useInset'
import { useMediaQuery } from './useMediaQuery'

const VIEWS: View[] = ['outside', 'seat', 'engine']
const VIEW_OF_ZONE = { exterior: 'outside', interior: 'seat', 'engine-bay': 'engine' } as const

export default function Explore() {
  useTitle(t('title'))
  const [car, setCar] = useState<Car | null>(null)
  const place = useRef<Group>(null)
  const [picked, setPicked] = useState<PartId | null>(null)
  const [shot, setShot] = useState<Shot>({ view: 'outside' })
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const { inset, dock, card } = useInset(useMediaQuery('(orientation: landscape)'))
  const engine = useArEngine()
  // While it starts, the browser may still be asking things, with this page behind its questions.
  const inAr = useAr((state) => state.phase !== 'off' && state.phase !== 'starting')

  const arFailed = useAr((state) => state.problem !== null)

  const [params] = useSearchParams()
  const support = useArSupport()
  /** Open at once for a learner who came here for AR. */
  const [arHelp, setArHelp] = useState(params.has('ar'))
  /** The part a link from the report wants to see. Shown once, as soon as the car is there. */
  const asked = useRef(params.get('part') as PartId | null)

  useEffect(() => stopLine, [])

  function choose(id: PartId) {
    setPicked(id)
    car?.use(id)
    const word = vocabularyByPart.get(id)
    if (word) playLine(word.wordLineId)
    else stopLine()
  }

  function tap(id: PartId) {
    choose(id)
    // Closing the bonnet leaves nothing to see under it.
    if (id === 'bonnet' && shot.view === 'engine') setShot({ view: 'outside' })
  }

  function chooseFromList(id: PartId) {
    const view = VIEW_OF_ZONE[partSpec(id).zone]
    if (id !== 'bonnet') car?.setOpen('bonnet', view === 'engine')
    setShot({ view, part: id })
    choose(id)
  }

  function goTo(view: View) {
    car?.setOpen('bonnet', view === 'engine')
    setShot({ view })
  }

  // The engine bay can be chosen while the car is still on its way.
  useEffect(() => {
    if (shot.view === 'engine') car?.setOpen('bonnet', true)
  }, [car])

  useEffect(() => {
    const id = asked.current
    if (!car || !id) return
    asked.current = null
    if (vocabularyByPart.has(id)) chooseFromList(id)
  })

  const highlight = useMemo(() => (picked ? [picked] : []), [picked])
  const partsButton = useRef<HTMLButtonElement>(null)
  function closeCard() {
    setPicked(null)
    // The Close button goes with the card. Without this the keyboard would start again at the top.
    partsButton.current?.focus()
  }
  const partCard = picked && <PartCard id={picked} onClose={closeCard} />

  return (
    <main className="relative h-dvh overflow-hidden bg-overcast">
      <h1 className="sr-only">{t('title')}</h1>
      <ShowError>
        <Canvas
          camera={{ fov: 40, near: 0.05, far: 120, position: [-3.2, 1.7, 3.6] }}
          dpr={[1, 2]}
          frameloop="demand"
          gl={{ stencil: true, toneMapping: NeutralToneMapping }}
          onPointerMissed={() => setPicked(null)}
          role="img"
          aria-label={t('car')}
        >
          <Daylight />
          {!inAr && <Surroundings />}
          <Suspense fallback={null}>
            <group ref={place}>
              <CarModel ref={setCar} highlight={highlight} onPartTap={tap} />
              <CarShadow />
            </group>
          </Suspense>
          {car && !inAr && (
            <CameraRig car={car} shot={shot} inset={inset} reducedMotion={reducedMotion} />
          )}
          {car && engine && <engine.Scene car={car} place={place} onPartTap={tap} />}
        </Canvas>
      </ShowError>

      {!car && (
        <p role="status" className="absolute inset-0 grid place-items-center p-6 text-lg">
          {t('loading')}
        </p>
      )}

      <header
        hidden={inAr}
        className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-4 *:pointer-events-auto"
      >
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="grid min-h-12 place-items-center rounded-plate bg-paint px-4 text-lg font-semibold ring-2 ring-tarmac"
          >
            {t('back')}
          </Link>
          <LPlate />
        </div>
        <PartsList opener={partsButton} onChoose={chooseFromList} />
        {car && engine && <Button onClick={engine.start}>{t('startAr')}</Button>}
        {!engine && support && support !== 'ready' && (
          <Button aria-expanded={arHelp} onClick={() => setArHelp(!arHelp)}>
            {t('startAr')}
          </Button>
        )}
        <ArProblemNote />
        {support && support !== 'ready' && (engine ? arFailed : arHelp) && (
          <ArHelp
            support={support}
            onClose={() => (engine ? updateAr({ problem: null }) : setArHelp(false))}
          />
        )}
      </header>

      <div
        ref={dock}
        hidden={inAr}
        className="pointer-events-none absolute inset-x-0 bottom-0 flex max-h-full flex-col items-center gap-3 p-4 *:pointer-events-auto landscape:items-start"
      >
        <div
          ref={card}
          aria-live="polite"
          className="max-h-[calc(100dvh-10rem)] min-h-0 w-full max-w-md overflow-y-auto p-1 empty:p-0 landscape:absolute landscape:end-3 landscape:bottom-2 landscape:max-h-[calc(100dvh-5rem)] landscape:w-82"
        >
          {!inAr && partCard}
        </div>
        {car && !picked && (
          <p className="rounded-plate bg-paint/85 px-4 py-2 text-center">{t('hint')}</p>
        )}
        <fieldset className="grid w-full max-w-md shrink-0 grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] sm:flex sm:w-fit sm:max-w-full sm:flex-wrap rounded-plate bg-paint p-1 ring-2 ring-tarmac">
          <legend className="sr-only">{t('views')}</legend>
          {VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={shot.view === view}
              onClick={() => goTo(view)}
              className="min-h-11 rounded-md px-3 font-semibold aria-pressed:bg-route aria-pressed:text-white sm:px-5"
            >
              {t(view)}
            </button>
          ))}
        </fieldset>
      </div>

      {inAr &&
        engine &&
        createPortal(<ArOverlay engine={engine}>{partCard}</ArOverlay>, engine.overlay)}
    </main>
  )
}

/** The car file may not arrive, or the browser may have no 3D graphics. */
class ShowError extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? <Broken /> : this.props.children
  }
}

function Broken() {
  return (
    <div
      role="alert"
      className="absolute inset-0 z-10 grid place-content-center gap-4 bg-overcast p-6 text-center text-lg"
    >
      <p>{t('broken')}</p>
      <Button onClick={() => location.reload()}>{t('retry')}</Button>
    </div>
  )
}
