import { randomBytes } from 'node:crypto'
import { join } from 'node:path'

export type LimitsConfig = {
  secret: string
  /** Scored recordings per visitor per day. */
  visitorDaily: number
  /** Scored recordings per day for everyone together: the cap on the bill. */
  totalDaily: number
  /** Scored recordings per network address per day, so new tokens gain nobody a new share. */
  addressDaily: number
  maxConcurrent: number
  /** How many proxies of our own sit in front. 0 means X-Forwarded-For is not believed. */
  trustedProxyHops: number
  /** Where the counters survive a restart; null keeps them in memory only. */
  file: string | null
  secureCookie: boolean
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): LimitsConfig {
  const production = env.NODE_ENV === 'production'
  const number = (name: string, fallback: number, min: number) => {
    const text = env[name]
    if (text === undefined || text === '') return fallback
    const value = Number(text)
    if (!Number.isInteger(value) || value < min)
      throw new Error(`${name} must be a whole number of at least ${min}`)
    return value
  }

  let secret = env.SESSION_SECRET ?? ''
  if (production && secret.length < 32)
    throw new Error('Set SESSION_SECRET to at least 32 random characters (openssl rand -hex 32)')
  if (!secret) secret = randomBytes(32).toString('hex')

  return {
    secret,
    visitorDaily: number('VISITOR_DAILY_LIMIT', 60, 0),
    totalDaily: number('TOTAL_DAILY_LIMIT', 2000, 0),
    // A whole class can share one address, and so can the customers of a mobile network.
    addressDaily: number('ADDRESS_DAILY_LIMIT', 300, 0),
    maxConcurrent: number('MAX_CONCURRENT_SCORING', 8, 1),
    trustedProxyHops: number('TRUSTED_PROXY_HOPS', 0, 0),
    file: env.LIMITS_FILE || join(import.meta.dirname, '../../.cache/limits.json'),
    secureCookie: production,
  }
}
