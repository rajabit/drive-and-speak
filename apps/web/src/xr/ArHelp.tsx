import { Button, buttonClass } from '../ui/Button'
import { t } from './strings'
import { type ArSupport, chromeLink } from './support'

/** Why the car cannot be shown in the room here, and what to do about it. */
export function ArHelp(props: { support: Exclude<ArSupport, 'ready'>; onClose(): void }) {
  const { support, onClose } = props
  return (
    <div
      role="status"
      className="grid basis-full gap-3 rounded-plate bg-paint p-4 ring-2 ring-tarmac"
    >
      <p>{t(support)}</p>
      {support === 'use-chrome' && <p className="font-semibold break-all">{location.host}</p>}
      <div className="flex flex-wrap gap-2">
        {support === 'use-chrome' && (
          <a href={chromeLink('/explore')} className={buttonClass()}>
            {t('openChrome')}
          </a>
        )}
        <Button tone="plain" onClick={onClose}>
          {t('stay')}
        </Button>
      </div>
    </div>
  )
}
