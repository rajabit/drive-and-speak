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
  type Caller,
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
  'address-limit': 429,
  'daily-budget': 503,
  busy: 503,
  'provider-failed': 502,
} as const satisfies Record<Code, number>

const REFUSAL = {
  'visitor-limit': 'You have used all of today’s recordings. Try again tomorrow.',
  'address-limit': 'This network has used all of today’s recordings. Try again tomorrow.',
  'daily-budget': 'Speech scoring is full for today. Try again tomorrow.',
} as const

const COOKIE = 'ds_session'

type Env = { Variables: { caller: Caller } }

const fail = (c: Context, code: Code, message: string) =>
  c.json({ error: { code, message } } satisfies ApiError, STATUS[code])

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
  const addressOf = (c: Context) =>
    clientAddress(socketAddress(c), c.req.header('X-Forwarded-For'), limits.config.trustedProxyHops)

  // Everything that can be refused is refused before the recording is read.
  app.use('/speech/*', async (c, next) => {
    const visitor = limits.visitorOf(bearer(c))
    if (!visitor) return fail(c, 'no-session', 'Ask for a new session')
    const caller = { visitor, address: addressOf(c) }
    const refusal = limits.refusal(caller)
    if (refusal) return fail(c, refusal, REFUSAL[refusal])
    const leave = limits.enter(caller)
    if (!leave) return fail(c, 'busy', 'Busy. Please try again.')
    c.set('caller', caller)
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
    // The cookie brings a returning visitor back after a reload without a new token.
    const held = limits.visitorOf(bearer(c)) ?? limits.visitorOf(getCookie(c, COOKIE) ?? '')
    const session: SessionResponse = limits.open(addressOf(c), held)
    setCookie(c, COOKIE, session.token, {
      path: '/api/session',
      httpOnly: true,
      sameSite: 'Strict',
      secure: limits.config.secureCookie,
      maxAge: TOKEN_LIFETIME_MS / 1000,
    })
    return c.json(session)
  })

  /** Counts the recording and runs the provider: the only way to reach it. */
  async function score<T extends object>(c: Context<Env>, run: () => Promise<T>) {
    const caller = c.get('caller')
    // Checked again: others may have used the rest while the recording was uploading.
    const refusal = limits.refusal(caller)
    if (refusal) return fail(c, refusal, REFUSAL[refusal])
    limits.count(caller)
    const result = await run()
    return c.json({ ...result, remaining: limits.remaining(caller) })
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
