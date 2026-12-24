type Props = { label: string; icon: keyof typeof ICONS; pressed?: boolean; onClick(): void }

const ICONS = {
  recentre: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
  phone:
    'M9 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 9l-2 3 2 3M20 9l2 3-2 3',
}

/** A small tool at the edge, so the road stays in view. */
export function IconButton({ label, icon, pressed, onClick }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className="grid size-12 place-items-center rounded-plate bg-paint text-tarmac ring-2 ring-tarmac ring-inset aria-pressed:bg-motorway aria-pressed:text-white"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7">
        <path
          d={ICONS[icon]}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )
}
