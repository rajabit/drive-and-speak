/** The learner's plate, which marks Learning mode and nothing else. */
export function LPlate({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 40 40" role="img" aria-label={label} className="size-9 shrink-0">
      <rect x="0.5" y="0.5" width="39" height="39" rx="2" className="fill-paint stroke-kerb" />
      <path d="M11 7h8v19h11v7H11z" className="fill-stop" />
    </svg>
  )
}
