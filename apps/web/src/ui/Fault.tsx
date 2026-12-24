import { Component, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, buttonClass } from './Button'
import { defineStrings } from './strings'
import { useTitle } from './useTitle'

const t = defineStrings({
  failed: "This page didn't load. Check your internet connection, then try again.",
  retry: 'Try again',
  missing: "There's no page at this address.",
  home: 'Go to the home page',
})

const layout =
  'mx-auto grid min-h-dvh max-w-xl content-center justify-items-start gap-5 p-6 text-lg'

/** A screen loads when it is first opened, and by then the connection may be gone. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" className={layout}>
        <p>{t('failed')}</p>
        <Button onClick={() => location.reload()}>{t('retry')}</Button>
      </main>
    )
  }
}

export function NoSuchPage() {
  useTitle(t('missing'))
  return (
    <main className={layout}>
      <p>{t('missing')}</p>
      <Link to="/" className={buttonClass()}>
        {t('home')}
      </Link>
    </main>
  )
}
