import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { defineStrings } from './strings'
import { useTitle } from './useTitle'

const t = defineStrings({ back: 'Home' })

type Props = {
  title: string
  /** Sits in the right-hand corner, for example the L-plate. */
  aside?: ReactNode
  children: ReactNode
  className?: string
}

/** The frame around a screen: way home and what this screen is. */
export function Page({ title, aside, children, className = '' }: Props) {
  useTitle(title)
  return (
    <div className={`flex min-h-dvh flex-col ${className}`}>
      <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <Link
          to="/"
          className="no-print inline-flex min-h-11 min-w-11 justify-self-start items-center gap-1 rounded-plate font-semibold"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" />
          </svg>
          {t('back')}
        </Link>
        <h1 className="col-start-2 min-w-0 text-center text-xl font-bold">{title}</h1>
        {aside && <div className="justify-self-end">{aside}</div>}
      </header>
      {children}
    </div>
  )
}
