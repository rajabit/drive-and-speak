import { lines, prompts } from '@ds/content'
import { ApiErrorSchema, SessionResponseSchema } from '@ds/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../app'
import { createLimits, type LimitsConfig } from '../limits'
import { fakeSpeech } from '../speech/fake'
import { SpeechFailure, type SpeechProvider } from '../speech/provider'
import { type AccountsConfig, accountsFromEnv } from './config'
import { createLingua } from './lingua'
import { isFromThisSite } from './origin'
import { localPath, withFailure } from './returnPath'

const KEY = 'a-test-key-of-at-least-32-characters'
const config: AccountsConfig = {
  serviceKey: KEY,
  internalUrl: 'http://laravel.internal',
  publicUrl: 'https://www.test',
  secureCookie: true,
}
const TOKEN = '7|a-drive-token'
const RESERVATION = '0192f0c5-8f0e-7c3a-9a55-0b6f5b0f4a11'
const USAGE = {
  enforced: true,
  unlimited: false,
  weekly: { percent: 40, resets_at: '2027-01-08T10:00:00Z' },
  monthly: { percent: null, resets_at: null },
}
const OWN = { Origin: 'https://drive.test', Host: 'drive.test' }

const lineId = [...lines.keys()][0] as string
const promptId = [...prompts.values()].find((prompt) => !prompt.slot)?.id as string

const live: SpeechProvider = {
  ...fakeSpeech,
  kind: 'live',
  drivers: { lines: 'speechsuper', answers: 'gemini' },
}

type Reply = { status: number; body?: unknown } | Error

/** The LinguaCulture app, as far as this API knows it. Answers can be changed per path. */
function website() {
  const answers: Record<string, Reply> = {
    'drive/sign-in': { status: 200, body: { token: TOKEN, user_id: 5, name: 'Sam' } },
    'drive/session': { status: 200, body: { user_id: 5, name: 'Sam', usage: USAGE } },
    'drive/sign-out': { status: 204 },
    'usage/reserve': { status: 201, body: { id: RESERVATION } },
    [`usage/${RESERVATION}/settle`]: { status: 200, body: {} },
    [`usage/${RESERVATION}/release`]: { status: 200, body: {} },
  }
  const calls: { path: string; body: unknown; init: RequestInit }[] = []
  const send = (async (url: string, init: RequestInit) => {
    const path = url.replace('http://laravel.internal/api/internal/', '')
    calls.push({ path, body: JSON.parse(init.body as string), init })
    const answer = answers[path]
    if (!answer) throw new Error(`No answer for ${path}`)
    if (answer instanceof Error) throw answer
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
    })
  }) as typeof fetch
  const sent = (path: string) => calls.filter((call) => call.path === path).map(({ body }) => body)
  return { answers, calls, send, sent }
}

function setup(speech: SpeechProvider = live, changes: Partial<LimitsConfig> = {}) {
  const site = website()
  const clock = { now: Date.UTC(2027, 0, 5, 12) }
  const now = () => clock.now
  const limits = createLimits({ totalDaily: 100, maxConcurrent: 8, file: null, ...changes }, now)
  const lingua = createLingua(config, { fetch: site.send, now, retryPausesMs: [1, 1] })
  const app = createApp(speech, limits, lingua)

  const post = (
    path: string,
    fields: Record<string, string>,
    headers: Record<string, string> = { Cookie: `ds_account=${encodeURIComponent(TOKEN)}` },
  ) => {
    const body = new FormData()
    body.set('audio', new File([new Uint8Array([1])], 'a.webm', { type: 'audio/webm' }))
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    return app.request(`/api/speech/${path}`, {
      method: 'POST',
      body,
      headers: { ...OWN, ...headers },
    })
  }
  const say = (headers?: Record<string, string>) => post('pronunciation', { lineId }, headers)
  const answer = () => post('answer', { promptId })
  const session = (cookie = `ds_account=${encodeURIComponent(TOKEN)}`) =>
    app.request('/api/session', { headers: cookie ? { Cookie: cookie } : {} })

  /** Sets out for the website; returns the state and the cookie that belongs to it. */
  async function start(path = '/drive?mode=test') {
    const response = await app.request(`/api/auth/start?return=${encodeURIComponent(path)}`)
    const state = new URL(response.headers.get('Location') ?? '').searchParams.get('state') ?? ''
    return { response, state, cookie: response.headers.get('Set-Cookie')?.split(';')[0] ?? '' }
  }
  const callback = (query: string, cookie = '') =>
    app.request(`/api/auth/callback?${query}`, { headers: cookie ? { Cookie: cookie } : {} })

  return { app, site, clock, say, answer, session, start, callback }
}

const errorOf = async (response: Response) => ApiErrorSchema.parse(await response.json()).error
const goesTo = (response: Response) => response.headers.get('Location')
const cookies = (response: Response) => response.headers.getSetCookie()

let log: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  // Whatever goes wrong, the log never helps anyone to sign in.
  const logged = JSON.stringify(log.mock.calls)
  for (const secret of [KEY, 'a-drive-token', 'the-code']) expect(logged).not.toContain(secret)
  vi.restoreAllMocks()
})

describe('signing in', () => {
  it('goes to the website and comes back to the same page', async () => {
    const { site, start, callback } = setup()
    const { response, state, cookie } = await start()
    expect(goesTo(response)).toBe(`https://www.test/connect/drive?state=${state}`)
    expect(state).toMatch(/^[\w-]{32}$/)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/api/auth', 'Max-Age=900'])
      expect(cookies(response)[0]).toContain(part)

    const back = await callback(`code=the-code&state=${state}`, cookie)
    expect(goesTo(back)).toBe('/drive?mode=test')
    expect(site.sent('drive/sign-in')).toEqual([{ code: 'the-code' }])
    const [forgotten, kept] = cookies(back)
    expect(forgotten).toMatch(/^ds_sign_in=;.*Max-Age=0/)
    expect(kept).toContain(`ds_account=${encodeURIComponent(TOKEN)};`)
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api;'])
      expect(`${kept};`).toContain(part)
  })

  it('refuses an answer that belongs to another browser', async () => {
    const { site, start, callback } = setup()
    const { state, cookie } = await start('/quiz')
    const other = await start('/quiz')
    for (const attempt of [
      await callback(`code=the-code&state=${state}`),
      await callback(`code=the-code&state=${other.state}`, cookie),
      await callback('code=the-code', cookie),
      await callback('code=the-code&state=', 'ds_sign_in=.%2Fquiz'),
    ]) {
      expect(goesTo(attempt)).toMatch(/^\/(quiz)?\?sign-in=failed$/)
      expect(cookies(attempt).join()).not.toContain('ds_account')
    }
    expect(site.calls).toEqual([])
  })

  it('comes back without details when it is given up, refused or broken', async () => {
    const { site, start, callback } = setup()
    const failed = '/drive?mode=test&sign-in=failed'
    const { state, cookie } = await start()
    expect(goesTo(await callback('', cookie))).toBe(failed)

    site.answers['drive/sign-in'] = { status: 422, body: { message: 'This code is not valid' } }
    expect(goesTo(await callback(`code=the-code&state=${state}`, cookie))).toBe(failed)
    expect(log).not.toHaveBeenCalled()

    site.answers['drive/sign-in'] = new TypeError('fetch failed')
    expect(goesTo(await callback(`code=the-code&state=${state}`, cookie))).toBe(failed)
    expect(log).toHaveBeenCalledOnce()
  })

  it('never leads to another site', async () => {
    const { start, callback } = setup()
    for (const path of ['//evil.test', '/\\evil.test', 'https://evil.test', '/.//evil.test']) {
      const { state, cookie } = await start(path)
      expect(goesTo(await callback(`code=the-code&state=${state}`, cookie)), path).toBe('/')
    }
    // Another site under the same domain can plant a cookie.
    const planted = `ds_sign_in=${encodeURIComponent('abc.//evil.test')}`
    expect(goesTo(await callback('code=the-code&state=abc', planted))).toBe('/')
  })
})

describe('return path', () => {
  it('keeps pages of this app', () => {
    for (const path of ['/', '/drive?mode=test#top', '/explore?part=horn', '/%2F%2Fevil.test'])
      expect(localPath(path)).toBe(path)
  })
  it.each([
    undefined,
    '',
    'drive',
    '//evil.test',
    '///evil.test',
    '/\\evil.test',
    '\\\\evil.test',
    '/\t/evil.test',
    '/\n/evil.test',
    '/.//evil.test',
    '/a/..//evil.test',
    '/%2e//evil.test',
    'https://evil.test',
    'javascript:alert(1)',
    '//',
    `/${'a'.repeat(1000)}`,
  ])('takes the home page instead of %j', (path) => {
    expect(localPath(path)).toBe('/')
  })
  it('adds the failure to an address that has more in it', () => {
    expect(withFailure('/drive?mode=test#top')).toBe('/drive?mode=test&sign-in=failed#top')
  })
})

describe('session', () => {
  it('shows the account and the latest usage', async () => {
    const { site, session } = setup()
    expect(SessionResponseSchema.parse(await (await session()).json())).toEqual({
      needsSignIn: false,
      account: { name: 'Sam' },
      usage: {
        enforced: true,
        unlimited: false,
        weekly: { percent: 40, resetsAt: '2027-01-08T10:00:00Z' },
        monthly: { percent: null, resetsAt: null },
      },
    })
    await session()
    expect(site.sent('drive/session')).toEqual([{ token: TOKEN }, { token: TOKEN }])
  })
  it('asks a visitor to sign in without asking the website', async () => {
    const { site, session } = setup()
    const signedOut = { needsSignIn: true, account: null, usage: null }
    expect(await (await session('')).json()).toEqual(signedOut)
    expect(site.calls).toEqual([])

    site.answers['drive/session'] = { status: 401 }
    const ended = await session()
    expect(await ended.json()).toEqual(signedOut)
    expect(cookies(ended)[0]).toMatch(/^ds_account=;.*Max-Age=0.*Path=\/api/)
  })
  it('does not call a learner signed out when the website is down', async () => {
    const { site, session } = setup()
    site.answers['drive/session'] = new TypeError('fetch failed')
    const response = await session()
    expect(response.status).toBe(502)
    expect(cookies(response)).toEqual([])
  })
  it('ends on both sides when signing out', async () => {
    const { app, site } = setup()
    const response = await app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: { ...OWN, Cookie: `ds_account=${encodeURIComponent(TOKEN)}` },
    })
    expect(response.status).toBe(204)
    expect(cookies(response)[0]).toMatch(/^ds_account=;/)
    await vi.waitFor(() => expect(site.sent('drive/sign-out')).toEqual([{ token: TOKEN }]))
  })
})

describe('scored speech', () => {
  it('needs an account', async () => {
    const { site, say } = setup()
    const response = await say({})
    expect(response.status).toBe(401)
    expect((await errorOf(response)).code).toBe('sign-in-required')
    expect(site.calls).toEqual([])

    site.answers['drive/session'] = { status: 401 }
    expect((await errorOf(await say())).code).toBe('sign-in-required')
  })

  it('is charged to the learner by who scores it, and settled afterwards', async () => {
    const { site, say, answer } = setup()
    expect((await say()).status).toBe(200)
    expect((await answer()).status).toBe(200)
    expect(site.sent('usage/reserve')).toEqual([
      { user_id: 5, feature: 'drive', driver: 'speechsuper', units: { lines: 1 } },
      { user_id: 5, feature: 'drive', driver: 'gemini', units: { answers: 1 } },
    ])
    await vi.waitFor(() =>
      expect(site.sent(`usage/${RESERVATION}/settle`)).toEqual([
        { units: { lines: 1 } },
        { units: { answers: 1 } },
      ]),
    )
    expect(site.sent(`usage/${RESERVATION}/release`)).toEqual([])
    // The account is remembered for a moment.
    expect(site.sent('drive/session')).toHaveLength(1)
    for (const { init } of site.calls) {
      expect(init.headers).toMatchObject({ 'X-Service-Key': KEY })
      expect(init.redirect).toBe('error')
    }
  })

  it('asks again who the learner is within a minute', async () => {
    const { site, clock, say } = setup()
    await say()
    clock.now += 60_000
    site.answers['drive/session'] = { status: 401 }
    expect((await say()).status).toBe(401)
  })

  it('passes on which allowance is used up, and asks no provider', async () => {
    const scorePronunciation = vi.fn(live.scorePronunciation)
    const { site, say } = setup({ ...live, scorePronunciation })
    site.answers['usage/reserve'] = {
      status: 429,
      body: {
        code: 'usage_limit',
        period: 'weekly',
        resets_at: '2027-01-08T10:00:00Z',
        message: 'You have used your weekly AI allowance.',
      },
    }
    const response = await say()
    expect(response.status).toBe(429)
    expect(await errorOf(response)).toEqual({
      code: 'usage-limit',
      period: 'weekly',
      resetsAt: '2027-01-08T10:00:00Z',
      message: 'You have used your weekly AI allowance.',
    })
    expect(scorePronunciation).not.toHaveBeenCalled()
  })

  it('is given back when nobody had to be paid for it', async () => {
    const { site, say, answer } = setup({
      ...live,
      scorePronunciation: (audio, line, onFree) => {
        onFree?.()
        return live.scorePronunciation(audio, line)
      },
      gradeAnswer: (audio, prompt, plate, onFree) => {
        onFree?.()
        return live.gradeAnswer(audio, prompt, plate)
      },
    })
    for (const record of [say, answer]) expect((await record()).status).toBe(200)
    await vi.waitFor(() => expect(site.sent(`usage/${RESERVATION}/release`)).toHaveLength(2))
    expect(site.sent(`usage/${RESERVATION}/settle`)).toEqual([])
  })

  it('is given back when the provider fails', async () => {
    const scorePronunciation = () =>
      Promise.reject(new SpeechFailure('provider-failed', 'Gemini answered 500'))
    const { site, say } = setup({ ...live, scorePronunciation })
    expect((await errorOf(await say())).code).toBe('provider-failed')
    await vi.waitFor(() => expect(site.sent(`usage/${RESERVATION}/release`)).toHaveLength(1))
    expect(site.sent(`usage/${RESERVATION}/settle`)).toEqual([])
  })

  it.each<[string, Reply]>([
    ['is down', new TypeError('fetch failed')],
    ['fails', { status: 500, body: { message: 'Server Error' } }],
    ['refuses our key', { status: 401, body: { message: 'Invalid service key.' } }],
    ['sends something else', { status: 201, body: { id: 'no uuid' } }],
    ['is throttling', { status: 429, body: { message: 'Too Many Attempts.' } }],
  ])('is refused while the website %s', async (_, reply) => {
    const scorePronunciation = vi.fn(live.scorePronunciation)
    const { site, say } = setup({ ...live, scorePronunciation })
    site.answers['usage/reserve'] = reply
    const response = await say()
    expect(response.status).toBe(502)
    expect((await errorOf(response)).code).toBe('provider-failed')
    expect(scorePronunciation).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('usage/reserve'))
  })

  it('reaches the learner even when it cannot be settled', async () => {
    const { site, say } = setup()
    const path = `usage/${RESERVATION}/settle`
    site.answers[path] = { status: 500 }
    expect((await say()).status).toBe(200)
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce())
    expect(site.sent(path)).toHaveLength(3)
  })

  it('does not charge what the daily cap turns away after all', async () => {
    const { site, say } = setup(live, { totalDaily: 1 })
    const codes = (await Promise.all([say(), say()])).map((response) => response.status)
    expect(codes.sort()).toEqual([200, 503])
    await vi.waitFor(() => expect(site.sent(`usage/${RESERVATION}/release`)).toHaveLength(1))
    expect(site.sent(`usage/${RESERVATION}/settle`)).toHaveLength(1)
  })

  it('takes no more than two places for one learner', async () => {
    const waiting: (() => void)[] = []
    const { say } = setup({
      ...live,
      async scorePronunciation(recording, line) {
        await new Promise<void>((resolve) => waiting.push(resolve))
        return fakeSpeech.scorePronunciation(recording, line)
      },
    })
    const running = [say(), say()]
    await vi.waitFor(() => expect(waiting).toHaveLength(2))
    expect((await errorOf(await say())).code).toBe('busy')
    for (const finish of waiting) finish()
    for (const response of await Promise.all(running)) expect(response.status).toBe(200)
  })
})

describe('requests from other sites', () => {
  it.each([
    ['a sibling site', { Origin: 'https://www.drive.test' }],
    ['the website', { Origin: 'https://linguaculture.test' }],
    ['nobody in particular', { Origin: 'null' }],
    ['a sibling, by the word of the browser', { 'Sec-Fetch-Site': 'same-site' }],
  ])('are refused from %s', async (_, headers) => {
    const { app, site, say } = setup()
    const cookie = { Cookie: `ds_account=${encodeURIComponent(TOKEN)}` }
    expect((await say({ ...cookie, ...headers })).status).toBe(403)
    const signOut = await app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: { ...OWN, ...cookie, 'Content-Type': 'application/json', ...headers },
    })
    expect(signOut.status).toBe(403)
    expect(site.calls).toEqual([])
  })
  it('needs to know where a request comes from', () => {
    expect(isFromThisSite(new Headers({ Host: 'drive.test' }))).toBe(false)
    expect(isFromThisSite(new Headers({ Origin: 'https://drive.test' }))).toBe(false)
  })
  it('believes the browser when a proxy changes the host', () => {
    const headers = { Origin: 'http://localhost:5180', Host: '127.0.0.1:8790' }
    expect(isFromThisSite(new Headers(headers))).toBe(false)
    expect(isFromThisSite(new Headers({ ...headers, 'Sec-Fetch-Site': 'same-origin' }))).toBe(true)
  })
  it('ignores the port and HTTPS, which the proxies in front change', () => {
    const from = (Origin: string, Host: string) => isFromThisSite(new Headers({ Origin, Host }))
    expect(from('https://drive.test', 'drive.test')).toBe(true)
    expect(from('https://192.168.0.5:5181', '192.168.0.5:5181')).toBe(true)
    expect(from('http://localhost:8080', 'localhost')).toBe(true)
  })
})

describe('settings', () => {
  const env = {
    INTERNAL_SERVICE_KEY: KEY,
    LINGUA_INTERNAL_URL: 'http://laravel:80/',
    LINGUA_PUBLIC_URL: 'https://www.test',
  }
  it('are read without a slash at the end', () => {
    expect(accountsFromEnv({ ...env, NODE_ENV: 'production' })).toEqual({
      serviceKey: KEY,
      internalUrl: 'http://laravel:80',
      publicUrl: 'https://www.test',
      secureCookie: true,
    })
  })
  it('are all named when they are missing', () => {
    expect(() => accountsFromEnv({})).toThrow(
      /INTERNAL_SERVICE_KEY.*LINGUA_INTERNAL_URL.*LINGUA_PUBLIC_URL/,
    )
    expect(() => accountsFromEnv({ ...env, INTERNAL_SERVICE_KEY: 'short' })).toThrow('32')
    expect(() => accountsFromEnv({ ...env, LINGUA_INTERNAL_URL: 'laravel' })).toThrow('http://')
  })
  it('are needed for live speech', () => {
    const limits = createLimits({ totalDaily: 1, maxConcurrent: 1, file: null })
    expect(() => createApp(live, limits, null)).toThrow('accounts')
    expect(() => createApp(fakeSpeech, limits, null)).not.toThrow()
  })
})
