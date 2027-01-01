import { type Ref, useContext } from 'react'
import { signInHref, whenText } from '../account/links'
import type { Limit } from '../account/session'
import { Button, buttonClass } from '../ui/Button'
import { defineStrings } from '../ui/strings'
import { SignInNote } from './signInNote'

const t = defineStrings({
  signInWhy: 'Scores need a LinguaCulture account. Without one, say it aloud and go on.',
  signIn: 'Sign in to have your speaking scored',
  weekly: 'Not enough of your weekly AI allowance is left for this.',
  monthly: 'Not enough of your monthly AI allowance is left for this.',
  resets: 'It starts again on',
  meanwhile: 'Until then, say it aloud and go on without a score.',
  retry: 'Try again',
})

type Props = {
  /** Null: the learner has to sign in. */
  limit: Limit | null
  onRetry(): void
  ref: Ref<HTMLDivElement>
}

/** In place of the record button, when a recording could not be scored. */
export function Blocked({ limit, onRetry, ref }: Props) {
  const { note, returnTo } = useContext(SignInNote)
  return (
    <div ref={ref} tabIndex={-1} className="grid gap-3 rounded-plate bg-paint p-4 text-base">
      {limit ? (
        <>
          <p className="font-semibold">{t(limit.period)}</p>
          <p>
            {t('resets')} {whenText(limit.resetsAt)}.
          </p>
          <p>{t('meanwhile')}</p>
          <Button tone="plain" onClick={onRetry}>
            {t('retry')}
          </Button>
        </>
      ) : (
        <>
          <p>{t('signInWhy')}</p>
          {note && <p className="font-semibold">{note}</p>}
          <a href={signInHref(returnTo)} className={buttonClass()}>
            {t('signIn')}
          </a>
        </>
      )}
    </div>
  )
}
