import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { ApiError, Usage } from '@ds/contracts'
import { z } from 'zod'
import type { AccountsConfig } from './config'

const TIMEOUT_MS = 5_000
/** Shorter than a minute, so that signing out elsewhere or a closed account is noticed soon. */
const REMEMBER_MS = 30_000
const RETRY_PAUSES_MS = [500, 2_000, 5_000]

const SignInSchema = z.object({ token: z.string().min(1) })
const PeriodSchema = z
  .object({ percent: z.number().nullable(), resets_at: z.string().nullable() })
  .transform(({ percent, resets_at }) => ({ percent, resetsAt: resets_at }))
const SessionSchema = z.object({
  user_id: z.number().int(),
  name: z.string(),
  usage: z.object({
    enforced: z.boolean(),
    unlimited: z.boolean(),
    weekly: PeriodSchema,
    monthly: PeriodSchema,
  }),
})
const ReservationSchema = z.object({ id: z.uuid() })
const LimitSchema = z.object({
  code: z.literal('usage_limit'),
  period: z.enum(['weekly', 'monthly']),
  resets_at: z.string(),
  message: z.string(),
})

export type Account = { id: number; name: string; usage: Usage }
export type Units = { lines: 1 } | { answers: 1 }
export type UsageLimit = Extract<ApiError['error'], { code: 'usage-limit' }>

/** The LinguaCulture app did not do what it should. The message holds no keys, codes or tokens. */
export class AccountsFault extends Error {}

/** The learner's allowance does not cover this recording. */
export class UsageLimitReached extends Error {
  constructor(readonly limit: UsageLimit) {
    super(limit.message)
  }
}

/** Tests swap these; the server uses the defaults. */
type Options = { fetch?: typeof fetch; now?: () => number; retryPausesMs?: number[] }

export type Lingua = ReturnType<typeof createLingua>

/** The learners' accounts and their AI allowance, both kept by the LinguaCulture app. */
export function createLingua(config: AccountsConfig, options: Options = {}) {
  const { fetch: send = fetch, now = Date.now, retryPausesMs = RETRY_PAUSES_MS } = options
  const known = new Map<string, { account: Account; until: number }>()

  async function post(path: string, body: object): Promise<{ status: number; body: unknown }> {
    try {
      const response = await send(`${config.internalUrl}/api/internal/${path}`, {
        method: 'POST',
        headers: {
          'X-Service-Key': config.serviceKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        // Another address must never get the key.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const text = await response.text()
      return { status: response.status, body: readJson(text) }
    } catch (error) {
      const { name, cause } = error as Error & { cause?: { code?: string; message?: string } }
      const reason = cause?.code ?? cause?.message ?? name
      throw new AccountsFault(`LinguaCulture could not be reached for ${path} (${reason})`)
    }
  }

  /** For news the learner should not wait for, and which may safely arrive twice. */
  async function report(path: string, body: object) {
    for (const pause of [...retryPausesMs, null])
      try {
        const { status } = await post(path, body)
        if (status >= 200 && status < 300) return
        throw unexpected(path, status)
      } catch (error) {
        if (pause === null) console.error(`Gave up: ${(error as Error).message}`)
        else await sleep(pause)
      }
  }

  return {
    config,

    /** Exchanges the one-time code for a token; null when the code is no good. */
    async signIn(code: string): Promise<string | null> {
      const { status, body } = await post('drive/sign-in', { code })
      if (status === 422) return null
      return read(SignInSchema, 'drive/sign-in', status, 200, body).token
    },

    /** Whose token this is, or null when it has ended. `fresh` is for showing the latest usage. */
    async accountOf(token: string, { fresh = false } = {}): Promise<Account | null> {
      const key = createHash('sha256').update(token).digest('base64url')
      const hit = known.get(key)
      if (!fresh && hit && hit.until > now()) return hit.account
      known.delete(key)
      const { status, body } = await post('drive/session', { token })
      if (status === 401) return null
      const { user_id, name, usage } = read(SessionSchema, 'drive/session', status, 200, body)
      const account = { id: user_id, name, usage }
      for (const [other, { until }] of known) if (until <= now()) known.delete(other)
      known.set(key, { account, until: now() + REMEMBER_MS })
      return account
    },

    signOut(token: string) {
      known.delete(createHash('sha256').update(token).digest('base64url'))
      void report('drive/sign-out', { token })
    },

    /**
     * Charges a recording to the learner before it is scored. Afterwards call `settle`, or
     * `release` when there is no score; neither throws or needs waiting for.
     */
    async reserve(account: Account, driver: string, units: Units) {
      const { status, body } = await post('usage/reserve', {
        user_id: account.id,
        feature: 'drive',
        driver,
        units,
      })
      const refused = status === 429 && LimitSchema.safeParse(body).data
      if (refused)
        throw new UsageLimitReached({
          code: 'usage-limit',
          message: refused.message,
          period: refused.period,
          resetsAt: refused.resets_at,
        })
      const { id } = read(ReservationSchema, 'usage/reserve', status, 201, body)
      return {
        settle: () => void report(`usage/${id}/settle`, { units }),
        release: () => void report(`usage/${id}/release`, {}),
      }
    },
  }
}

const unexpected = (path: string, status: number) =>
  new AccountsFault(`LinguaCulture answered ${status} for ${path}`)

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function read<T>(
  schema: z.ZodType<T>,
  path: string,
  status: number,
  wanted: number,
  body: unknown,
) {
  if (status !== wanted) throw unexpected(path, status)
  const result = schema.safeParse(body)
  if (!result.success) throw new AccountsFault(`LinguaCulture sent a broken reply for ${path}`)
  return result.data
}
