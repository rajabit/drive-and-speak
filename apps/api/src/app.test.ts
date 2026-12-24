import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lines, prompts } from '@ds/content'
import { AnswerResultSchema, PronunciationResultSchema, SessionResponseSchema } from '@ds/contracts'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app'
import {
  clientAddress,
  configFromEnv,
  createLimits,
  type LimitsConfig,
  TOKEN_LIFETIME_MS,
} from './limits'
import { addressKey } from './limits/address'
import { createToken } from './limits/token'
import { fakeSpeech } from './speech/fake'
import { SpeechFailure, type SpeechProvider } from './speech/provider'

const NOON = Date.UTC(2026, 0, 10, 12)
const config: LimitsConfig = {
  secret: 's'.repeat(32),
  visitorDaily: 3,
  totalDaily: 100,
  addressDaily: 50,
  maxConcurrent: 4,
  trustedProxyHops: 1,
  file: null,
  secureCookie: false,
}

const lineId = [...lines.keys()][0] as string
const promptId = [...prompts.values()].find((prompt) => !prompt.slot)?.id as string
const audio = () => new File([new Uint8Array([1, 2, 3])], 'a.webm', { type: 'audio/webm' })

function setup(changes: Partial<LimitsConfig> = {}, speech: SpeechProvider = fakeSpeech) {
  const clock = { now: NOON }
  const limits = createLimits({ ...config, ...changes }, () => clock.now)
  const app = createApp(speech, limits)

  const session = (address = '203.0.113.1', headers: Record<string, string> = {}) =>
    app.request('/api/session', {
      method: 'POST',
      headers: { 'X-Forwarded-For': address, ...headers },
    })
  const token = async (address?: string) =>
    SessionResponseSchema.parse(await (await session(address)).json()).token

  const post = (
    path: string,
    auth: string | null,
    fields: Record<string, string | File>,
    address = '203.0.113.1',
  ) => {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    const headers: Record<string, string> = { 'X-Forwarded-For': address }
    if (auth !== null) headers.Authorization = `Bearer ${auth}`
    return app.request(`/api/speech/${path}`, { method: 'POST', body, headers })
  }
  const say = (auth: string | null, id = lineId, address?: string) =>
    post('pronunciation', auth, { audio: audio(), lineId: id }, address)

  return { app, clock, limits, session, token, post, say }
}

const code = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code
const left = async (response: Response) =>
  ((await response.json()) as { remaining: number }).remaining

/** A provider that waits until told to finish. */
function slowSpeech() {
  const waiting: (() => void)[] = []
  const speech: SpeechProvider = {
    ...fakeSpeech,
    async scorePronunciation(recording, line) {
      await new Promise<void>((resolve) => waiting.push(resolve))
      return fakeSpeech.scorePronunciation(recording, line)
    },
  }
  const release = () => {
    for (const resolve of waiting.splice(0)) resolve()
  }
  return { speech, waiting, release }
}

describe('speech API', () => {
  it('scores a line', async () => {
    const { say, token } = setup()
    const response = await say(await token())
    expect(response.status).toBe(200)
    expect(PronunciationResultSchema.parse(await response.json()).remaining).toBe(2)
  })
  it('grades an answer', async () => {
    const { post, token } = setup()
    const response = await post('answer', await token(), { audio: audio(), promptId })
    expect(response.status).toBe(200)
    AnswerResultSchema.parse(await response.json())
  })
  it('refuses text it does not know, so nobody can send their own', async () => {
    const { say, token } = setup()
    expect((await say(await token(), 'made-up')).status).toBe(404)
  })
  it('counts only what reaches scoring', async () => {
    const { say, post, token } = setup()
    const auth = await token()
    await say(auth, 'made-up')
    await post('pronunciation', auth, { lineId })
    expect(await left(await say(auth))).toBe(2)
  })
  it('sends security headers and is never cached', async () => {
    const { app } = setup()
    const { headers } = await app.request('/api/health')
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('Content-Security-Policy')).toContain("default-src 'none'")
    expect(headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('tokens', () => {
  it('are required', async () => {
    const { say } = setup()
    expect(await code(await say(null))).toBe('no-session')
    expect(await code(await say('dev'))).toBe('no-session')
  })
  it('cannot be forged or changed', async () => {
    const { say, token } = setup()
    const [visitor, expiry, signature] = (await token()).split('.')
    const forged = [
      createToken('another secret', 'me', NOON),
      `someone.${expiry}.${signature}`,
      `${visitor}.${Number(expiry) + 1}.${signature}`,
      `${visitor}.${expiry}.${signature?.slice(0, -1)}`,
      `${visitor}.${expiry}`,
      `${visitor}.${expiry}.${signature}.x`,
    ]
    for (const attempt of forged) expect((await say(attempt)).status, attempt).toBe(401)
  })
  it('expire', async () => {
    const { say, token, clock } = setup()
    const auth = await token()
    clock.now += TOKEN_LIFETIME_MS
    expect(await code(await say(auth))).toBe('no-session')
  })
})

describe('limits', () => {
  it('stops a visitor at the daily limit and starts again at midnight UTC', async () => {
    const { say, token, clock } = setup()
    const auth = await token()
    for (const expected of [2, 1, 0]) expect(await left(await say(auth))).toBe(expected)
    const refused = await say(auth)
    expect(refused.status).toBe(429)
    expect(await code(refused)).toBe('visitor-limit')
    clock.now = Date.UTC(2026, 0, 11, 0, 0, 1)
    expect(await left(await say(auth))).toBe(2)
  })

  it('limits an address, so asking for new tokens gains nothing', async () => {
    const { say, token } = setup({ addressDaily: 2 })
    expect(await left(await say(await token()))).toBe(1)
    expect(await left(await say(await token()))).toBe(0)
    const refused = await say(await token())
    expect(refused.status).toBe(429)
    expect(await code(refused)).toBe('address-limit')
    expect((await say(await token(), lineId, '203.0.113.2')).status).toBe(200)
  })

  it('lets a whole class behind one address start', async () => {
    const { say, token } = setup()
    for (let i = 0; i < 30; i++) expect((await say(await token())).status).toBe(200)
  })

  it('gives a returning visitor the same count back, by cookie or token', async () => {
    const { session, say } = setup()
    const first = await session()
    const cookie = first.headers.get('Set-Cookie') ?? ''
    expect(cookie).toContain('HttpOnly')
    const { token } = SessionResponseSchema.parse(await first.json())
    await say(token)
    for (let i = 0; i < 5; i++) {
      const again = await session('203.0.113.1', { Cookie: cookie.split(';')[0] ?? '' })
      expect(await left(again)).toBe(2)
    }
    const byHeader = await session('203.0.113.1', { Authorization: `Bearer ${token}` })
    expect(await left(byHeader)).toBe(2)
  })

  it('caps the whole day', async () => {
    const { say, token } = setup({ totalDaily: 2 })
    const first = await token('203.0.113.1')
    const second = await token('203.0.113.2')
    expect(await left(await say(first))).toBe(1)
    expect(await left(await say(second))).toBe(0)
    const refused = await say(first)
    expect(refused.status).toBe(503)
    expect(await code(refused)).toBe('daily-budget')
  })

  it('lets exactly the limit through when requests arrive together', async () => {
    const { say, token } = setup({ visitorDaily: 100, totalDaily: 3, maxConcurrent: 50 })
    const tokens = await Promise.all(Array.from({ length: 8 }, (_, i) => token(`198.51.100.${i}`)))
    const responses = await Promise.all(tokens.map((auth) => say(auth)))
    expect(responses.filter((r) => r.status === 200)).toHaveLength(3)
    expect(responses.filter((r) => r.status === 503)).toHaveLength(5)
  })

  it('limits how many are scored at once, without counting the ones turned away', async () => {
    const slow = slowSpeech()
    const { say, token } = setup({ maxConcurrent: 2, visitorDaily: 10 }, slow.speech)
    const [a, b, c] = ['198.51.100.1', '198.51.100.2', '198.51.100.3']
    const auth = await token()
    const running = [say(await token(), lineId, a), say(await token(), lineId, b)]
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(2))
    const busy = await say(auth, lineId, c)
    expect(busy.status).toBe(503)
    expect(await code(busy)).toBe('busy')
    slow.release()
    await Promise.all(running)
    const next = say(auth, lineId, c)
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(1))
    slow.release()
    expect(await left(await next)).toBe(9)
  })

  it('keeps half the places free from any one address', async () => {
    const slow = slowSpeech()
    const { say, token } = setup({ maxConcurrent: 4 }, slow.speech)
    const running = [say(await token()), say(await token())]
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(2))
    expect(await code(await say(await token()))).toBe('busy')
    running.push(say(await token(), lineId, '203.0.113.2'))
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(3))
    slow.release()
    for (const response of await Promise.all(running)) expect(response.status).toBe(200)
  })

  it('passes on why the provider refused, and counts what could not be read', async () => {
    let failure = new SpeechFailure('bad-request', 'The recording could not be read as audio')
    const speech: SpeechProvider = {
      ...fakeSpeech,
      scorePronunciation: () => Promise.reject(failure),
    }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { say, token } = setup({ visitorDaily: 2 }, speech)
    const auth = await token()

    const refused = await say(auth)
    expect(refused.status).toBe(400)
    expect(await code(refused)).toBe('bad-request')
    expect(log).toHaveBeenLastCalledWith('The recording could not be read as audio')

    failure = new SpeechFailure('provider-failed', 'Gemini answered 500')
    expect(await code(await say(auth))).toBe('provider-failed')
    expect(await code(await say(auth))).toBe('visitor-limit')
    vi.restoreAllMocks()
  })

  it('counts a scoring the provider failed, and frees its place', async () => {
    const broken: SpeechProvider = {
      ...fakeSpeech,
      scorePronunciation: () => Promise.reject(new Error('down')),
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { say, session, token } = setup({ maxConcurrent: 1, visitorDaily: 10 }, broken)
    const auth = await token()
    expect((await say(auth)).status).toBe(502)
    expect((await say(auth)).status).toBe(502)
    const again = await session('203.0.113.1', { Authorization: `Bearer ${auth}` })
    expect(await left(again)).toBe(8)
    vi.restoreAllMocks()
  })
})

describe('saved counts', () => {
  const file = () => join(mkdtempSync(join(tmpdir(), 'limits-')), 'limits.json')

  it('survive a restart and hold no addresses', async () => {
    const path = file()
    const before = setup({ file: path, totalDaily: 1 })
    const auth = await before.token()
    await before.say(auth, lineId, '203.0.113.77')
    expect(readFileSync(path, 'utf8')).not.toContain('203.0.113')

    const after = setup({ file: path, totalDaily: 1 })
    expect(await code(await after.say(auth))).toBe('daily-budget')
  })

  it('are never silently thrown away', () => {
    const path = file()
    writeFileSync(path, '{"day":')
    expect(() => setup({ file: path })).toThrow('damaged')
  })
})

describe('client address', () => {
  it('ignores the header unless a proxy is trusted', () => {
    expect(clientAddress('10.0.0.1', '1.2.3.4', 0)).toBe('10.0.0.1')
  })
  it('takes what our own proxy added, not what the caller claimed', () => {
    expect(clientAddress('10.0.0.1', '6.6.6.6, 1.2.3.4', 1)).toBe('1.2.3.4')
    expect(clientAddress('10.0.0.1', '6.6.6.6, 1.2.3.4, 10.0.0.2', 2)).toBe('1.2.3.4')
  })
  it('counts an IPv6 network as one', () => {
    const key = (address: string) => addressKey('secret', address)
    expect(key('2001:db8:1:2::1')).toBe(key('2001:0db8:0001:00ff:ffff::9'))
    expect(key('2001:db8:1:2::1')).not.toBe(key('2001:db8:1:102::1'))
    expect(key('::ffff:1.2.3.4')).toBe(key('1.2.3.4'))
  })
})

describe('settings', () => {
  it('will not start in production without a real secret', () => {
    expect(() => configFromEnv({ NODE_ENV: 'production' })).toThrow('SESSION_SECRET')
    expect(() => configFromEnv({ NODE_ENV: 'production', SESSION_SECRET: 'short' })).toThrow()
  })
  it('makes a random secret in development', () => {
    expect(configFromEnv({}).secret).not.toBe(configFromEnv({}).secret)
  })
  it('refuses a limit that is not a number', () => {
    expect(() => configFromEnv({ TOTAL_DAILY_LIMIT: 'lots' })).toThrow('TOTAL_DAILY_LIMIT')
  })
})
