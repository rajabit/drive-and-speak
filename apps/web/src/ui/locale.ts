import { useEffect } from 'react'
import { create } from 'zustand'

export type Locale = 'fa' | 'en'
const KEY = 'ds-locale'

function saved(): Locale {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'fa'
  } catch {
    return 'fa'
  }
}

export const useLocale = create<{ locale: Locale; setLocale(locale: Locale): void }>((set) => ({
  locale: saved(),
  setLocale(locale) {
    try {
      localStorage.setItem(KEY, locale)
    } catch {
      // Private window: the choice lasts until the page closes.
    }
    set({ locale })
  },
}))

/** Keeps the page's language and reading direction in step with the chosen interface language. */
export function useDocumentLocale() {
  const locale = useLocale((state) => state.locale)
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr'
  }, [locale])
}

/**
 * Interface text for one feature. Each feature keeps its own `strings.ts`:
 *   export const useStrings = defineStrings({ start: { fa: 'شروع', en: 'Start' } })
 */
export function defineStrings<K extends string>(table: Record<K, Record<Locale, string>>) {
  return () => {
    const locale = useLocale((state) => state.locale)
    return (key: K) => table[key][locale]
  }
}
