/**
 * Whether a request comes from our own pages. SameSite cookies are not enough: every other site
 * under linguaculture.net counts as the same site. hono/csrf lets JSON through unchecked.
 */
export function isFromThisSite(headers: Headers): boolean {
  // The browser's own word, which no page can change and no proxy needs to understand.
  const relation = headers.get('Sec-Fetch-Site')
  if (relation) return relation === 'same-origin'
  // Safari before 16.4 does not send it. Only host names are compared, because the proxies in
  // front take away HTTPS and sometimes the port.
  const origin = headers.get('Origin') ?? ''
  const host = `http://${headers.get('Host')}`
  return (
    URL.canParse(origin) &&
    URL.canParse(host) &&
    new URL(origin).hostname === new URL(host).hostname
  )
}
