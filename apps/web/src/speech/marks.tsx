/** Shapes that carry the verdict, so colour is never the only sign. */

export function Tick() {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0 text-route" aria-hidden="true">
      <path d="M3 10.5 8 15.5 17 5" fill="none" stroke="currentColor" strokeWidth="3" />
    </svg>
  )
}

/** The red triangle of a British warning sign. */
export function Warning() {
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0 text-stop" aria-hidden="true">
      <path
        d="M10 3 18 17H2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}
