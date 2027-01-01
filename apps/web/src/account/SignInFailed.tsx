import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Button, buttonClass } from '../ui/Button'
import { defineStrings } from '../ui/strings'
import { signInHref } from './links'

const t = defineStrings({
  failed: 'Signing in did not work. You can try again, or carry on without an account.',
  retry: 'Try again',
  close: 'Close',
})

/** Shown over whichever page the learner comes back to. */
export function SignInFailed() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(search)
  const marked = params.get('sign-in') === 'failed'
  const [shown, setShown] = useState(false)

  // The message stays, but a reload or a shared link must not bring it back.
  useEffect(() => {
    if (!marked) return
    setShown(true)
    params.delete('sign-in')
    navigate({ pathname, search: params.toString(), hash }, { replace: true })
  }, [marked])

  if (!shown) return null
  return (
    <div
      role="alert"
      className="fixed inset-x-3 top-3 z-50 mx-auto grid max-w-md gap-3 rounded-plate bg-paint p-4 text-tarmac shadow-lg ring-2 ring-stop"
    >
      <p className="font-semibold">{t('failed')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <a href={signInHref()} className={buttonClass()}>
          {t('retry')}
        </a>
        <Button tone="plain" onClick={() => setShown(false)}>
          {t('close')}
        </Button>
      </div>
    </div>
  )
}
