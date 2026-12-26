import { Button, buttonClass } from '../ui/Button'
import { t } from './strings'
import { type ArSupport, chromeLink } from './support'

/** Made from car.glb by assets-src/car/quick-look.mjs. */
const QUICK_LOOK_CAR = '/models/car.usdz'

/** What the learner has to do or know to see the car in the room on this device. */
export function ArHelp(props: { support: Exclude<ArSupport, 'ready'>; onClose(): void }) {
  const { support, onClose } = props
  return (
    <div
      role="status"
      className="grid basis-full gap-3 rounded-plate bg-paint p-4 ring-2 ring-tarmac"
    >
      <p>{t(support)}</p>
      {(support === 'use-chrome' || support === 'use-safari') && (
        <p className="font-semibold break-all">{location.host}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {support === 'use-chrome' && (
          <a href={chromeLink('/explore')} className={buttonClass()}>
            {t('openChrome')}
          </a>
        )}
        {support === 'quick-look' && (
          <a rel="ar" href={QUICK_LOOK_CAR} className={buttonClass()}>
            {/* Safari opens the viewer straight away only for a link whose one element is a picture. */}
            <img alt="" hidden />
            {t('openViewer')}
          </a>
        )}
        <Button tone="plain" onClick={onClose}>
          {t('stay')}
        </Button>
      </div>
    </div>
  )
}
