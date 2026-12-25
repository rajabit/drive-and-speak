import { type ReactNode, useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import type { ArEngine } from './engine'
import { type ArSize, updateAr, useAr } from './state'
import { t } from './strings'

const SIZES: ArSize[] = ['real', 'table']
const HELP_AFTER_MS = 9000

/** Buttons and advice over the camera picture. `children` is the word card. */
export function ArOverlay({ engine, children }: { engine: ArEngine; children: ReactNode }) {
  const { phase, size } = useAr()
  const advice = useAdvice()

  // Without this, a tap on a button would also reach the car behind it.
  useEffect(() => {
    const { overlay } = engine
    const keep = (event: Event) => {
      if ((event.target as Element).closest('[data-solid]')) event.preventDefault()
    }
    overlay.addEventListener('beforexrselect', keep)
    return () => overlay.removeEventListener('beforexrselect', keep)
  }, [engine])

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col justify-between gap-4 p-4 *:pointer-events-auto">
      <div data-solid className="flex shrink-0 flex-wrap items-start justify-between gap-2">
        <Button tone="plain" onClick={engine.stop}>
          {t('exit')}
        </Button>
        <fieldset className="flex rounded-plate bg-paint p-1 ring-2 ring-tarmac">
          <legend className="sr-only">{t('size')}</legend>
          {SIZES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={size === option}
              onClick={() => updateAr({ size: option })}
              className="min-h-11 rounded-md px-3 font-semibold aria-pressed:bg-route aria-pressed:text-white"
            >
              {t(option)}
            </button>
          ))}
        </fieldset>
        {phase === 'placed' && (
          <Button tone="plain" onClick={engine.moveCar}>
            {t('move')}
          </Button>
        )}
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-col gap-3">
        {(!children || advice === 'lost') && (
          <p role="status" className="rounded-plate bg-paint px-4 py-3 text-center text-lg">
            {t(advice)}
          </p>
        )}
        <div data-solid aria-live="polite" className="min-h-0 overflow-y-auto p-1 empty:p-0">
          {phase === 'placed' && children}
        </div>
      </div>
    </div>
  )
}

function useAdvice() {
  const { phase, size, tracking } = useAr()
  const [slow, setSlow] = useState(false)
  const searching = phase === 'searching'
  useEffect(() => {
    if (!searching) return
    const timer = setTimeout(() => setSlow(true), HELP_AFTER_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [searching])

  if (phase === 'starting' || phase === 'off') return 'starting'
  if (!tracking) return 'lost'
  if (searching) return slow ? 'searchingLong' : 'searching'
  if (phase === 'found') return size === 'real' ? 'foundReal' : 'foundTable'
  return 'placed'
}

/** Says in the ordinary viewer what AR is waiting for, or why it did not start or stopped. */
export function ArProblemNote() {
  const { phase, problem } = useAr()
  if (phase === 'starting')
    return (
      <p role="status" className="basis-full rounded-plate bg-paint px-4 py-3">
        {t('opening')}
      </p>
    )
  if (!problem) return null
  return (
    <p role="alert" className="basis-full rounded-plate bg-paint px-4 py-3">
      {t(problem)}
    </p>
  )
}
