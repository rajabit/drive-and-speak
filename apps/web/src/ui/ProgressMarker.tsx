import { formatNumber } from './format'
import { defineStrings, useLocale } from './locale'

const useStrings = defineStrings({ of: { fa: 'از', en: 'of' } })

export type StepState = 'done' | 'missed' | 'current' | 'ahead'

// Height differs as well as colour, so a missed step reads without colour.
const STEPS: Record<StepState, string> = {
  done: 'h-2 bg-number',
  missed: 'h-1 bg-number/60',
  current: 'h-3.5 bg-paint',
  ahead: 'h-1 bg-paint/35',
}

/** Where the learner is, as a route number and a row of road markings. */
export function ProgressMarker({ current, steps }: { current: number; steps: StepState[] }) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  return (
    <div className="flex items-center gap-3 rounded-plate bg-route px-4 py-2 text-white">
      <p className="shrink-0 font-semibold">
        <span className="text-xl text-number">{formatNumber(current, locale)}</span> {t('of')}{' '}
        {formatNumber(steps.length, locale)}
      </p>
      <div aria-hidden="true" className="flex h-4 min-w-0 grow items-center gap-1">
        {steps.map((state, index) => (
          <span key={index} className={`min-w-0 grow rounded-full ${STEPS[state]}`} />
        ))}
      </div>
    </div>
  )
}
