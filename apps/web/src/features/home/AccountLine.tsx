import type { Usage } from '@ds/contracts'
import { useEffect, useRef, useState } from 'react'
import { signInHref, whenText } from '../../account/links'
import { isLimited, signOut, useSession } from '../../account/session'
import { t } from './strings'

const link = 'font-semibold text-motorway underline underline-offset-4'

/** Who is signed in and how much of the allowance is left. Nothing where there are no accounts. */
export function AccountLine() {
  const { session, unavailable } = useSession()
  const [failed, setFailed] = useState(false)
  const signIn = useRef<HTMLAnchorElement>(null)
  const signingOut = useRef(false)
  const account = session?.account

  // The sign-out button is gone, so the keyboard goes to what replaced it.
  useEffect(() => {
    if (!signingOut.current || !signIn.current) return
    signingOut.current = false
    signIn.current.focus()
  })

  if (!account && !session?.needsSignIn)
    return unavailable ? <p className="mt-6 text-kerb">{t('unavailable')}</p> : null

  return (
    <section aria-label={t('account')} className="mt-6 grid gap-2 border-t border-kerb/40 pt-3">
      {account ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 wrap-anywhere">
              {t('signedInAs')} <strong>{account.name}</strong>
            </p>
            <button
              type="button"
              className={`${link} min-h-11 min-w-11 cursor-pointer`}
              onClick={async () => {
                signingOut.current = true
                setFailed(!(await signOut()))
              }}
            >
              {t('signOut')}
            </button>
          </div>
          {isLimited(session.usage) && <Allowance usage={session.usage} />}
          {failed && (
            <p role="alert" className="text-stop">
              {t('signOutFailed')}
            </p>
          )}
        </>
      ) : (
        <p>
          <a
            ref={signIn}
            href={signInHref()}
            className={`${link} inline-flex min-h-11 items-center`}
          >
            {t('signIn')}
          </a>{' '}
          {t('signInWhy')}
        </p>
      )}
    </section>
  )
}

function Allowance({ usage }: { usage: Usage }) {
  return (
    <div className="grid gap-2 text-base">
      <h2 className="text-kerb">{t('allowance')}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {(['weekly', 'monthly'] as const).map((period) => {
          const { percent, resetsAt } = usage[period]
          if (percent === null) return null
          const used = Math.round(percent)
          return (
            <li key={period} className="grid content-start gap-1">
              <p className="flex justify-between gap-2 font-semibold">
                <span>{t(period)}</span>
                <span>
                  {used}% {t('used')}
                </span>
              </p>
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-paint">
                <div className="h-full bg-route" style={{ width: `${used}%` }} />
              </div>
              {resetsAt && (
                <p className="text-sm text-kerb">
                  {t('resets')} {whenText(resetsAt)}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
