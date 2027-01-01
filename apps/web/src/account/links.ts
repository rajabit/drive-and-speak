/** Where to go to sign in and come back. A plain navigation, not a route of this app. */
export function signInHref(returnTo = location.pathname + location.search) {
  const url = new URL(returnTo, location.origin)
  url.searchParams.delete('sign-in')
  return `/api/auth/start?return=${encodeURIComponent(url.pathname + url.search)}`
}

const WHEN = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

/** A day and time where the learner is. */
export const whenText = (iso: string) => WHEN.format(new Date(iso))
