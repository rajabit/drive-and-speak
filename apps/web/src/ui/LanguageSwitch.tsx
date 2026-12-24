import { useLocale } from './locale'

/** Offers the other language, written in that language. */
export function LanguageSwitch() {
  const { locale, setLocale } = useLocale()
  const other = locale === 'fa' ? 'en' : 'fa'
  return (
    <button
      type="button"
      lang={other}
      dir={other === 'fa' ? 'rtl' : 'ltr'}
      onClick={() => setLocale(other)}
      className="min-h-11 min-w-11 cursor-pointer rounded-plate px-3 font-semibold underline underline-offset-4"
    >
      {other === 'fa' ? 'فارسی' : 'English'}
    </button>
  )
}
