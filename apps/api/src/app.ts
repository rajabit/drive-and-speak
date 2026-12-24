import { lines, prompts } from '@ds/content'
import {
  AnswerFieldsSchema,
  type ApiError,
  MAX_AUDIO_BYTES,
  PronunciationFieldsSchema,
  type SessionResponse,
} from '@ds/contracts'
import { getConnInfo } from '@hono/node-server/conninfo'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie, setCookie } from 'hono/cookie'
import { secureHeaders } from 'hono/secure-headers'
import {
  clientAddress,
  configFromEnv,
  createLimits,
  type Limits,
  TOKEN_LIFETIME_MS,
} from './limits'
import { SpeechFailure, type SpeechProvider } from './speech/provider'

type Code = ApiError['error']['code']
const STATUS = {
  'bad-request': 400,
  'no-session': 401,
  'unknown-id': 404,
  'visitor-limit': 429,
  'daily-budget': 503,
  'provider-failed': 502,
} as const satisfies Record<Code, number>

const REFUSAL = {
  'visitor-limit': 'You have used all of today’s recordings. Try again tomorrow.',
  'daily-budget': 'Speech scoring is full for today. Try again tomorrow.',
} as const

const COOKIE = 'ds_session'

type Env = { Variables: { visitor: string } }

const fail = (c: Context, code: Code, message: string, status: 503 | null = null) =>
  c.json({ error: { code, message } } satisfies ApiError, status ?? STATUS[code])

function socketAddress(c: Context) {
  // Absent when the app is called directly, as tests do.
  return c.env?.incoming ? (getConnInfo(c).remote.address ?? 'unknown') : 'unknown'
}

export function createApp(speech: SpeechProvider, limits: Limits = createLimits(configFromEnv())) {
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

  const bearer = (c: Context) => c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? ''

  // Everything that can be refused is refused before the recording is read.
  app.use('/speech/*', async (c, next) => {
    const visitor = limits.visitorOf(bearer(c))
    if (!visitor) return fail(c, 'no-session', 'Ask for a new session')
    const refusal = limits.refusal(visitor)
    if (refusal) return fail(c, refusal, REFUSAL[refusal])
    const leave = limits.enter(visitor)
    // The contract has no "busy" code; 503 tells a client to try again.
    if (!leave) return fail(c, 'provider-failed', 'Busy. Please try again.', 503)
    c.set('visitor', visitor)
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
    if (error instanceof SpeechFailure) {
      // Only the message: it is written to hold nothing the learner said.
      console.error(error.message)
      return fail(c, error.code, error.message)
    }
    console.error(error)
    return fail(c, 'provider-failed', 'Could not score this recording')
  })

  app.get('/health', (c) => c.json({ ok: true, speech: speech.kind }))

  app.post('/session', (c) => {
    // Another site must not be able to use up this address's tokens.
    if (c.req.header('Sec-Fetch-Site') === 'cross-site')
      return fail(c, 'bad-request', 'Not allowed from another site')
    // The cookie brings a returning visitor back after a reload without a new token.
    const held = limits.visitorOf(bearer(c)) ?? limits.visitorOf(getCookie(c, COOKIE) ?? '')
    const { trustedProxyHops, secureCookie } = limits.config
    const forwarded = c.req.header('X-Forwarded-For')
    const session: SessionResponse | null = held
      ? limits.renew(held)
      : limits.open(clientAddress(socketAddress(c), forwarded, trustedProxyHops))
    if (!session) return fail(c, 'visitor-limit', 'Too many new visitors from this network today.')
    setCookie(c, COOKIE, session.token, {
      path: '/api/session',
      httpOnly: true,
      sameSite: 'Strict',
      secure: secureCookie,
      maxAge: TOKEN_LIFETIME_MS / 1000,
    })
    return c.json(session)
  })

  /** Counts the recording and runs the provider: the only way to reach it. */
  async function score<T extends object>(c: Context<Env>, run: () => Promise<T>) {
    const visitor = c.get('visitor')
    // Checked again: others may have used the rest while the recording was uploading.
    const refusal = limits.refusal(visitor)
    if (refusal) return fail(c, refusal, REFUSAL[refusal])
    limits.count(visitor)
    const result = await run().catch((error: unknown) => {
      // Refused before any paid service saw it, so it costs the learner nothing.
      if (error instanceof SpeechFailure && error.code === 'bad-request') limits.uncount(visitor)
      throw error
    })
    return c.json({ ...result, remaining: limits.remaining(visitor) })
  }

  app.post('/speech/pronunciation', async (c) => {
    const form = await c.req.parseBody()
    const fields = PronunciationFieldsSchema.safeParse(form)
    if (!fields.success || !(form.audio instanceof File))
      return fail(c, 'bad-request', 'Send an audio file and a lineId')
    const line = lines.get(fields.data.lineId)
    if (!line) return fail(c, 'unknown-id', 'No such line')
    const recording = await toRecording(form.audio)
    return score(c, () => speech.scorePronunciation(recording, line))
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
    return score(c, () => speech.gradeAnswer(recording, prompt, fields.data.plate))
  })

  return app
}

async function toRecording(file: File) {
  return { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: file.type }
}
