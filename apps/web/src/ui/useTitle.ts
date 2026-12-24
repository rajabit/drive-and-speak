import { useEffect } from 'react'

/** Names the screen in the browser's tab and history, and for screen readers. */
export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} – Drive & Speak` : 'Drive & Speak'
  }, [title])
}
