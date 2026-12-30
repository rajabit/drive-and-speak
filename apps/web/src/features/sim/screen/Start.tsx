import { useState } from 'react'
import { Button } from '../../../ui/Button'
import { useSim } from '../store'
import { Panel } from './Panel'
import { startNew } from './startNew'
import { t } from './strings'

/** A phone or tablet with nothing but a finger to point with, so probably no keyboard. */
const touchOnly = () =>
  matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches

function Key({ children }: { children: string }) {
  return (
    <kbd className="grid size-8 place-items-center rounded-md sm:size-9 border-2 border-b-4 border-tarmac bg-paint font-sans text-lg font-bold">
      {children}
    </kbd>
  )
}

/** Laid out as on a keyboard: one key above three. */
function Cluster({ top, row }: { top: string; row: string[] }) {
  return (
    <span aria-hidden="true" className="grid justify-items-center gap-1">
      <Key>{top}</Key>
      <span className="flex gap-1">
        {row.map((key) => (
          <Key key={key}>{key}</Key>
        ))}
      </span>
    </span>
  )
}

function Keys() {
  return (
    <section aria-label={t('keys')}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3">
        <dt className="flex items-center gap-2">
          <Cluster top="↑" row={['←', '↓', '→']} />
          <span className="sr-only">{`${t('arrows')} ${t('or')} W A S D`}</span>
          {/* Both sets of keys are wider than the smallest phones, which have no keyboard. */}
          <span aria-hidden="true" className="hidden items-center gap-2 min-[360px]:flex">
            {t('or')}
            <Cluster top="W" row={['A', 'S', 'D']} />
          </span>
        </dt>
        <dd className="font-semibold">{t('drive')}</dd>
        <dt className="flex gap-1">
          <Key>Q</Key>
          <Key>E</Key>
        </dt>
        <dd className="font-semibold">{t('indicate')}</dd>
        <dt className="flex gap-1">
          <Key>Z</Key>
          <Key>C</Key>
        </dt>
        <dd className="font-semibold">{t('lookKeys')}</dd>
        <dt className="flex items-center gap-2">
          <svg viewBox="0 0 24 32" aria-hidden="true" className="h-10 w-8 shrink-0">
            <rect
              x="2"
              y="2"
              width="20"
              height="28"
              rx="10"
              className="fill-paint stroke-tarmac"
              strokeWidth="2.5"
            />
            <path d="M12 2v11M2 13h20" fill="none" className="stroke-tarmac" strokeWidth="2" />
          </svg>
          <span>{t('mouse')}</span>
        </dt>
        <dd className="font-semibold">{t('look')}</dd>
      </dl>
    </section>
  )
}

export function Start() {
  const ready = useSim((state) => state.ready)
  const [touch] = useState(touchOnly)

  const choices = [false, true]
  if (touch) choices.reverse()

  return (
    <Panel>
      <h1 className="text-3xl leading-tight font-extrabold text-route">{t('title')}</h1>
      <p className="text-lg leading-snug">{t('intro')}</p>
      <Keys />
      <p className="leading-snug text-kerb">
        {t('needKeys')} {t('trial')}
      </p>
      {/* Down over the panel's own padding, or the keys would show again below the buttons. */}
      <div className="sticky -bottom-[max(1.25rem,env(safe-area-inset-bottom))] -mx-1 mt-auto -mb-[max(1.25rem,env(safe-area-inset-bottom))] grid shrink-0 gap-2 bg-overcast px-1 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <p role="status" className="font-semibold">
          {t(ready ? 'ready' : 'loading')}
        </p>
        {choices.map((assisted, index) => (
          <Button
            key={String(assisted)}
            tone={index === 0 ? 'main' : 'plain'}
            // Not `disabled`: the keyboard can wait here for the road.
            aria-disabled={!ready}
            className="flex-col !gap-0 aria-disabled:!cursor-default aria-disabled:opacity-60"
            onClick={() => ready && startNew(assisted)}
          >
            {t(assisted ? 'assisted' : 'self')}
            {assisted && <span className="text-sm font-normal">{t('assistedNote')}</span>}
          </Button>
        ))}
      </div>
    </Panel>
  )
}
