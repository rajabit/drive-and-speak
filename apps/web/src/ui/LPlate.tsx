import { defineStrings } from './locale'

const useStrings = defineStrings({
  on: { fa: 'تابلوی L، نشانه‌ی حالت یادگیری', en: 'L-plate: Learning mode' },
  off: { fa: 'تابلوی L برداشته شد', en: 'L-plate taken off' },
})

const SIZES = { small: 'size-8', large: 'size-28' }

/**
 * The learner's plate. It marks Learning mode and nothing else; `peeled` pulls it
 * off, which is what a driver does after passing.
 */
export function LPlate({
  size = 'small',
  peeled = false,
}: {
  size?: keyof typeof SIZES
  peeled?: boolean
}) {
  const t = useStrings()
  return (
    <span
      role="img"
      aria-label={t(peeled ? 'off' : 'on')}
      className={`relative inline-block shrink-0 ${SIZES[size]}`}
    >
      {peeled && (
        // Where the plate was.
        <span className="absolute inset-0 rounded-sm border-2 border-dashed border-kerb" />
      )}
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className={`absolute inset-0 size-full drop-shadow-sm ${peeled ? 'peel' : ''}`}
      >
        <rect x="0.5" y="0.5" width="39" height="39" rx="2" className="fill-paint stroke-kerb" />
        <path d="M11 7h8v19h11v7H11z" className="fill-stop" />
      </svg>
    </span>
  )
}
