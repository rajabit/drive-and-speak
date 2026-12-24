import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { LanguageSwitch } from './LanguageSwitch'
import { defineStrings, useDocumentLocale } from './locale'

const useStrings = defineStrings({ back: { fa: 'خانه', en: 'Home' } })

type Props = {
  title: ReactNode
  /** Sits before the language switch, for example the L-plate. */
  aside?: ReactNode
  children: ReactNode
  className?: string
}

/** The frame around a screen: way home, what this screen is, language. */
export function Page({ title, aside, children, className = '' }: Props) {
  const t = useStrings()
  useDocumentLocale()
  return (
    <div className={`flex min-h-dvh flex-col ${className}`}>
      <header className="flex items-center gap-3 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <Link
          to="/"
          className="no-print inline-flex min-h-11 min-w-11 items-center gap-1 rounded-plate font-semibold"
        >
          {/* Points back along the reading direction. */}
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 rtl:-scale-x-100">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" />
          </svg>
          {t('back')}
        </Link>
        <h1 className="min-w-0 grow text-center text-xl font-bold">{title}</h1>
        {aside}
        <div className="no-print">
          <LanguageSwitch />
        </div>
      </header>
      {children}
    </div>
  )
}
