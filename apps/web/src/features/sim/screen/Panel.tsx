import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { t } from './strings'

/** Sits over the street: at the side on a wide screen, from the bottom on a narrow one. */
export function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-x-0 bottom-0 flex max-h-[84dvh] flex-col gap-4 overflow-y-auto rounded-t-2xl bg-overcast px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_0_24px_rgb(36_40_45/0.35)] lg:inset-y-0 lg:right-auto lg:max-h-none lg:w-[28rem] lg:rounded-none lg:px-7">
      <Link
        to="/"
        className="-mb-2 inline-flex min-h-11 shrink-0 items-center gap-1 self-start rounded-plate font-semibold"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6">
          <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
        {t('home')}
      </Link>
      {children}
    </div>
  )
}
