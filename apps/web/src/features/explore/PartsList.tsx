import { vocabularyByPart } from '@ds/content'
import { PART_IDS, type PartId, partSpec, ZONES } from '@ds/contracts'
import { useRef } from 'react'
import { Button } from '../../ui/Button'
import { partWord } from '../../ui/words'
import { useStrings } from './strings'

/** Every part by name: for finding one, and for learners who cannot tap the car. */
export function PartsList({ onChoose }: { onChoose(id: PartId): void }) {
  const t = useStrings()
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <Button tone="plain" onClick={() => dialog.current?.showModal()}>
        {t('parts')}
      </Button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click beside the list closes it; the keyboard has Escape */}
      <dialog
        ref={dialog}
        aria-label={t('parts')}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-auto h-[85dvh] w-[min(42rem,calc(100vw-2rem))] rounded-plate bg-paint text-tarmac backdrop:bg-tarmac/50"
      >
        <div className="flex h-full flex-col">
          <header className="flex items-center justify-between gap-4 p-4">
            <h2 className="text-2xl font-semibold">{t('parts')}</h2>
            <Button tone="plain" onClick={() => dialog.current?.close()}>
              {t('close')}
            </Button>
          </header>
          <div className="grow overflow-y-auto px-4 pb-6">
            {ZONES.map((zone) => (
              <section key={zone}>
                <h3 className="sticky top-0 bg-paint py-2 text-lg font-semibold">{t(zone)}</h3>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
                  {PART_IDS.filter((id) => partSpec(id).zone === zone).map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className="h-full min-h-12 w-full rounded-plate bg-overcast px-3 py-2 hover:outline-2"
                        onClick={() => {
                          dialog.current?.close()
                          onChoose(id)
                        }}
                      >
                        <span lang="en-GB" dir="ltr" className="block text-left font-semibold">
                          {partWord(id)}
                        </span>
                        <span lang="fa" dir="rtl" className="block text-right">
                          {vocabularyByPart.get(id)?.meaningFa}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}
