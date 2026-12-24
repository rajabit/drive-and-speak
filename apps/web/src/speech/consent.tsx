import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Button } from '../ui/Button'
import { defineStrings } from '../ui/strings'

const KEY = 'ds-speech-consent'

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) === 'yes'
  } catch {
    return false
  }
}

/** Whether the learner agreed to be recorded. Remembered on this device until withdrawn. */
export const useConsent = create<{ given: boolean; setGiven(given: boolean): void }>((set) => ({
  given: saved(),
  setGiven(given) {
    try {
      if (given) localStorage.setItem(KEY, 'yes')
      else localStorage.removeItem(KEY)
    } catch {
      // Private window: the choice lasts until the page closes.
    }
    set({ given })
  },
}))

const t = defineStrings({
  title: 'What happens to your voice?',
  recorded: 'We record your voice only after you press the record button.',
  sent: 'The recording goes to speech and AI services run by other companies, which score it. They may keep a copy for a while under their own rules.',
  deleted: 'Our server deletes the recording after scoring.',
  name: 'You never need to give real details. If you are asked your name, you can make one up.',
  agree: 'Agree and start recording',
  decline: 'Not now',
  withdraw: 'Withdraw permission',
})

function Facts() {
  return (
    <ul className="grid list-disc gap-1.5 ps-5">
      <li>{t('recorded')}</li>
      <li>{t('sent')}</li>
      <li>{t('deleted')}</li>
      <li>{t('name')}</li>
    </ul>
  )
}

/** Asked once, before the first recording. */
export function ConsentRequest({ onAgree, onDecline }: { onAgree(): void; onDecline(): void }) {
  const title = useRef<HTMLHeadingElement>(null)
  // The button that was pressed is gone, so take keyboard and screen reader users along.
  useEffect(() => title.current?.focus(), [])
  return (
    <section className="grid gap-3 rounded-plate bg-paint p-4 text-tarmac">
      <h3 ref={title} tabIndex={-1} className="text-xl font-semibold">
        {t('title')}
      </h3>
      <Facts />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onAgree}>{t('agree')}</Button>
        <Button tone="plain" onClick={onDecline}>
          {t('decline')}
        </Button>
      </div>
    </section>
  )
}

/** The same facts for later, with the way to take permission back. */
export function ConsentReminder() {
  const setGiven = useConsent((state) => state.setGiven)
  return (
    <details className="text-tarmac">
      <summary className="min-h-11 w-fit cursor-pointer content-center rounded-plate bg-overcast px-3 underline underline-offset-4">
        {t('title')}
      </summary>
      <div className="grid gap-3 rounded-plate bg-paint p-4">
        <Facts />
        <div>
          <Button tone="plain" onClick={() => setGiven(false)}>
            {t('withdraw')}
          </Button>
        </div>
      </div>
    </details>
  )
}
