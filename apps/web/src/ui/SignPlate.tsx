import type { ReactNode } from 'react'

type Props = { kind?: 'route' | 'local' | 'motorway'; children: ReactNode; className?: string }

const KINDS = {
  route: 'on-green bg-route text-white outline-white',
  local: 'bg-paint text-tarmac outline-tarmac',
  motorway: 'bg-motorway text-white outline-white',
}

/**
 * A British direction sign: flat colour with a border line set just inside the
 * edge. English on a plate always reads left to right.
 */
export function SignPlate({ kind = 'local', children, className = '' }: Props) {
  return (
    <div
      dir="ltr"
      lang="en-GB"
      className={`rounded-plate px-5 py-4 font-semibold shadow-[0_2px_0_rgb(36_40_45/0.25)] outline-2 -outline-offset-6 ${KINDS[kind]} ${className}`}
    >
      {children}
    </div>
  )
}
