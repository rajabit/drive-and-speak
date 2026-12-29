import { useEffect, useRef } from 'react'
import { Button } from '../../../ui/Button'
import { Panel } from './Panel'
import { t } from './strings'

export function Broken() {
  const heading = useRef<HTMLHeadingElement>(null)
  // It can come in the middle of a drive, whose panel had the focus.
  useEffect(() => heading.current?.focus(), [])
  return (
    <Panel>
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-3xl leading-tight font-extrabold text-route outline-none"
      >
        {t('title')}
      </h1>
      <p role="alert" className="text-lg leading-snug">
        {t('broken')}
      </p>
      <Button onClick={() => location.reload()}>{t('retry')}</Button>
    </Panel>
  )
}
