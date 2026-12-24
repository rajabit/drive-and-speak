import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const TOKEN_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

const sign = (secret: string, text: string) =>
  createHmac('sha256', secret).update(`token:${text}`).digest('base64url')

export const newVisitorId = () => randomBytes(12).toString('base64url')

/** `visitor.expiry.signature`: the server keeps no list of who it has let in. */
export function createToken(secret: string, visitor: string, now: number): string {
  const body = `${visitor}.${now + TOKEN_LIFETIME_MS}`
  return `${body}.${sign(secret, body)}`
}

/** The visitor id, or null when the token is forged, damaged or out of date. */
export function readToken(secret: string, token: string, now: number): string | null {
  const [visitor, expiry, signature, extra] = token.split('.')
  if (!visitor || !expiry || !signature || extra !== undefined) return null
  // Compared as text, so two spellings of the same bytes do not both pass.
  const expected = Buffer.from(sign(secret, `${visitor}.${expiry}`))
  const given = Buffer.from(signature)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return Number(expiry) > now ? visitor : null
}
