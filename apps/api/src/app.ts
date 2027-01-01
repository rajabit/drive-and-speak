import { lines, prompts } from '@ds/content'
import {
  AnswerFieldsSchema,
  type ApiError,
  MAX_AUDIO_BYTES,
  PronunciationFieldsSchema,
  type SessionResponse,
} from '@ds/contracts'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders } from 'hono/secure-headers'
import {
  type Account,
  AccountsFault,
  type Lingua,
  type Units,
  UsageLimitReached,
} from './accounts/lingua'
import { isFromThisSite } from './accounts/origin'
import { forgetToken, signInRoutes, tokenOf } from './accounts/routes'
import type { Limits } from './limits'
import { type Driver, type OnFree, SpeechFailure, type SpeechProvider } from './speech/provider'

type Code = ApiError['error']['code']
const STATUS = {
  'bad-request': 400,
  'sign-in-required': 401,
  'unknown-id': 404,
  'usage-limit': 429,
  'daily-budget': 503,
  busy: 503,
  'provider-failed': 502,
} as const satisfies Record<Code, number>

/** Null while nobody needs to sign in. */
type Env = { Variables: { account: Account | null } }

const fail = (c: Context, code: Exclude<Code, 'usage-limit'>, message: string) =>
  c.json({ error: { code, message } } satisfies ApiError, STATUS[code])

const full = (c: Context) =>
  fail(c, 'daily-budget', 'Speech scoring is full for today. Try again tomorrow.')

/** `lingua` is where scored speech is charged; null only when the scores are made up. */
export function createApp(speech: SpeechProvider, limits: Limits, lingua: Lingua | null) {
  if (speech.kind === 'live' && !lingua) throw new Error('Live speech must be charged to accounts')
  const app = new Hono<Env>().basePath('/api')

  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      xFrameOptions: 'DENY',
      // Whoever terminates HTTPS decides this; from here it could bind sibling sites.
      strictTransportSecurity: false,
    }),
  )
  app.use(async (c, next) => {
    await next()
    c.header('Cache-Control', 'no-store')
  })
  app.use(async (c, next) => {
    // The learner's cookie comes along by itself, so check who is asking.
    if (c.req.method === 'POST' && !isFromThisSite(c.req.raw.headers))
      return c.json(
        {
          error: { code: 'bad-request', message: 'Send this from the app itself' },
        } satisfies ApiError,
        403,
      )
    await next()
  })

  // Everything that can be refused is refused before the recording is read.
  app.use('/speech/*', async (c, next) => {
    if (limits.isFull()) return full(c)
    const account = lingua ? await accountFor(c, lingua) : null
    if (lingua && !account) return fail(c, 'sign-in-required', 'Sign in to have your speech scored')
    const leave = limits.enter(account?.id ?? null)
    if (!leave) return fail(c, 'busy', 'Busy. Please try again.')
    c.set('account', account)
    try {
      await next()
    } finally {
      leave()
    }
  })
  app.use(
    '/speech/*',
    bodyLimit({
      maxSize: MAX_AUDIO_BYTES + 4096,
      onError: (c) => fail(c, 'bad-request', 'Recording is too large'),
    }),
  )
  app.onError((error, c) => {
    if (error instanceof UsageLimitReached)
      return c.json({ error: error.limit } satisfies ApiError, STATUS['usage-limit'])
    if (error instanceof SpeechFailure) {
      // Only the message: it is written to hold nothing the learner said.
      console.error(error.message)
      return fail(c, error.code, error.message)
    }
    if (error instanceof AccountsFault) {
      console.error(error.message)
      return fail(c, 'provider-failed', 'We could not check your account. Try again in a moment.')
    }
    console.error(error)
    return fail(c, 'provider-failed', 'Could not score this recording')
  })

  app.get('/health', (c) => c.json({ ok: true, speech: speech.kind }))

  app.get('/session', async (c) => {
    const account = lingua && (await accountFor(c, lingua, { fresh: true }))
    return c.json({
      needsSignIn: lingua !== null && !account,
      account: account && { name: account.name },
      usage: account?.usage ?? null,
    } satisfies SessionResponse)
  })

  if (lingua) app.route('/auth', signInRoutes(lingua))

  /** Counts and charges the recording and runs the provider: the only way to reach it. */
  async function score<T extends object>(
    c: Context<Env>,
    driver: Driver,
    units: Units,
    run: (onFree: OnFree) => Promise<T>,
  ) {
    const account = c.get('account')
    const charge = lingua && account && (await lingua.reserve(account, driver, units))
    // Checked again: others may have used the rest while the recording was uploading.
    if (limits.isFull()) {
      charge?.release()
      return full(c)
    }
    try {
      limits.count()
      let close = charge?.settle
      const result = await run(() => {
        close = charge?.release
      })
      close?.()
      return c.json(result)
    } catch (error) {
      charge?.release()
      throw error
    }
  }

  app.post('/speech/pronunciation', async (c) => {
    const form = await c.req.parseBody()
    const fields = PronunciationFieldsSchema.safeParse(form)
    if (!fields.success || !(form.audio instanceof File))
      return fail(c, 'bad-request', 'Send an audio file and a lineId')
    const line = lines.get(fields.data.lineId)
    if (!line) return fail(c, 'unknown-id', 'No such line')
    const recording = await toRecording(form.audio)
    return score(c, speech.drivers.lines, { lines: 1 }, (onFree) =>
      speech.scorePronunciation(recording, line, onFree),
    )
  })

  app.post('/speech/answer', async (c) => {
    const form = await c.req.parseBody()
    const fields = AnswerFieldsSchema.safeParse(form)
    if (!fields.success || !(form.audio instanceof File))
      return fail(c, 'bad-request', 'Send an audio file and a promptId')
    const prompt = prompts.get(fields.data.promptId)
    if (!prompt) return fail(c, 'unknown-id', 'No such prompt')
    if (prompt.slot === 'number-plate' && !fields.data.plate)
      return fail(c, 'bad-request', 'This prompt needs the plate shown on screen')
    const recording = await toRecording(form.audio)
    return score(c, speech.drivers.answers, { answers: 1 }, (onFree) =>
      speech.gradeAnswer(recording, prompt, fields.data.plate, onFree),
    )
  })

  return app
}

/** The signed-in learner. Drops a cookie whose sign-in has ended. */
async function accountFor(c: Context, lingua: Lingua, options?: { fresh: boolean }) {
  const token = tokenOf(c)
  if (!token) return null
  const account = await lingua.accountOf(token, options)
  if (!account) forgetToken(c)
  return account
}

async function toRecording(file: File) {
  return { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: file.type }
}
