import type { Locale } from './locale'

/** Persian text gets Persian digits. */
export const formatNumber = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-GB')

export const formatPercent = (value: number, locale: Locale) =>
  locale === 'fa' ? `${formatNumber(value, 'fa')}٪` : `${value}%`
