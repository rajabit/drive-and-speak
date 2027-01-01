const MAX_LENGTH = 1000
/** Any address will do: only whether the path leads away from it matters. */
const HERE = 'http://here.invalid'

/**
 * A page of this app to go back to, or the home page for anything else. Read as browsers do, which
 * see another site in `//evil.com`, `/\evil.com` and `/<tab>/evil.com`.
 */
export function localPath(path: string | undefined): string {
  if (!path?.startsWith('/') || path.length > MAX_LENGTH || !URL.canParse(path, HERE)) return '/'
  const url = new URL(path, HERE)
  // `/.//evil.com` stays on this site, but what is left of it would not.
  if (url.origin !== HERE || url.pathname.startsWith('//')) return '/'
  return url.pathname + url.search + url.hash
}

/** The same page, told that signing in did not work. It is not told why. */
export function withFailure(path: string): string {
  const url = new URL(path, HERE)
  url.searchParams.set('sign-in', 'failed')
  return url.pathname + url.search + url.hash
}
