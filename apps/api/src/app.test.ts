import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lines, prompts } from '@ds/content'
import { AnswerResultSchema, PronunciationResultSchema, SessionResponseSchema } from '@ds/contracts'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from './app'
import { configFromEnv, createLimits, type LimitsConfig } from './limits'
import { fakeSpeech } from './speech/fake'
import { SpeechFailure, type SpeechProvider } from './speech/provider'

const NOON = Date.UTC(2026, 0, 10, 12)
const OWN = { Origin: 'http://app.test', Host: 'app.test' }

const lineId = [...lines.keys()][0] as string
const promptId = [...prompts.values()].find((prompt) => !prompt.slot)?.id as string
const audio = () => new File([new Uint8Array([1, 2, 3])], 'a.webm', { type: 'audio/webm' })

/** Made-up scores, for which nobody signs in. Accounts have their own tests. */
function setup(changes: Partial<LimitsConfig> = {}, speech: SpeechProvider = fakeSpeech) {
  const clock = { now: NOON }
  const config = { totalDaily: 100, maxConcurrent: 4, file: null, ...changes }
  const app = createApp(
    speech,
    createLimits(config, () => clock.now),
    null,
  )
  const post = (path: string, fields: Record<string, string | File>) => {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    return app.request(`/api/speech/${path}`, { method: 'POST', body, headers: OWN })
  }
  const say = (id = lineId) => post('pronunciation', { audio: audio(), lineId: id })
  return { app, clock, post, say }
}

const code = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code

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
    const response = await setup().say()
    expect(response.status).toBe(200)
    PronunciationResultSchema.parse(await response.json())
  })
  it('grades an answer', async () => {
    const response = await setup().post('answer', { audio: audio(), promptId })
    expect(response.status).toBe(200)
    AnswerResultSchema.parse(await response.json())
  })
  it('refuses text it does not know, so nobody can send their own', async () => {
    expect((await setup().say('made-up')).status).toBe(404)
  })
  it('sends security headers and is never cached', async () => {
    const { headers } = await setup().app.request('/api/health')
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('Content-Security-Policy')).toContain("default-src 'none'")
    expect(headers.get('Cache-Control')).toBe('no-store')
  })
  it('needs no account for made-up scores', async () => {
    const { app } = setup()
    const session = await (await app.request('/api/session')).json()
    expect(SessionResponseSchema.parse(session)).toEqual({
      needsSignIn: false,
      account: null,
      usage: null,
    })
    expect((await app.request('/api/auth/start')).status).toBe(404)
  })
})

describe('limits', () => {
  it('caps the whole day and starts again at midnight UTC', async () => {
    const { say, clock } = setup({ totalDaily: 2 })
    expect((await say()).status).toBe(200)
    expect((await say()).status).toBe(200)
    const refused = await say()
    expect(refused.status).toBe(503)
    expect(await code(refused)).toBe('daily-budget')
    clock.now = Date.UTC(2026, 0, 11, 0, 0, 1)
    expect((await say()).status).toBe(200)
  })

  it('counts only what reaches scoring', async () => {
    const { say, post } = setup({ totalDaily: 1 })
    await say('made-up')
    await post('pronunciation', { lineId })
    expect((await say()).status).toBe(200)
  })

  it('lets exactly the limit through when requests arrive together', async () => {
    const { say } = setup({ totalDaily: 3, maxConcurrent: 50 })
    const responses = await Promise.all(Array.from({ length: 8 }, () => say()))
    expect(responses.filter((r) => r.status === 200)).toHaveLength(3)
    expect(responses.filter((r) => r.status === 503)).toHaveLength(5)
  })

  it('limits how many are scored at once, without counting the ones turned away', async () => {
    const slow = slowSpeech()
    const { say } = setup({ maxConcurrent: 2, totalDaily: 3 }, slow.speech)
    const running = [say(), say()]
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(2))
    const busy = await say()
    expect(busy.status).toBe(503)
    expect(await code(busy)).toBe('busy')
    slow.release()
    await Promise.all(running)
    const next = say()
    await vi.waitFor(() => expect(slow.waiting).toHaveLength(1))
    slow.release()
    expect((await next).status).toBe(200)
  })

  it('passes on why the provider refused, and counts what could not be read', async () => {
    let failure = new SpeechFailure('bad-request', 'The recording could not be read as audio')
    const speech: SpeechProvider = {
      ...fakeSpeech,
      scorePronunciation: () => Promise.reject(failure),
    }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { say } = setup({ totalDaily: 2 }, speech)

    const refused = await say()
    expect(refused.status).toBe(400)
    expect(await code(refused)).toBe('bad-request')
    expect(log).toHaveBeenLastCalledWith('The recording could not be read as audio')

    failure = new SpeechFailure('provider-failed', 'Gemini answered 500')
    expect(await code(await say())).toBe('provider-failed')
    expect(await code(await say())).toBe('daily-budget')
    vi.restoreAllMocks()
  })

  it('frees the place of a scoring that failed', async () => {
    const broken: SpeechProvider = {
      ...fakeSpeech,
      scorePronunciation: () => Promise.reject(new Error('down')),
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { say } = setup({ maxConcurrent: 1 }, broken)
    expect((await say()).status).toBe(502)
    expect((await say()).status).toBe(502)
    vi.restoreAllMocks()
  })
})

describe('saved count', () => {
  const file = () => join(mkdtempSync(join(tmpdir(), 'limits-')), 'limits.json')

  it('survives a restart', async () => {
    const path = file()
    await setup({ file: path, totalDaily: 1 }).say()
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({ day: '2026-01-10', total: 1 })
    expect(await code(await setup({ file: path, totalDaily: 1 }).say())).toBe('daily-budget')
  })

  it('goes on from a file with the counts per visitor that used to be kept', async () => {
    const path = file()
    writeFileSync(path, '{"day":"2026-01-10","total":1,"visitors":{"a":1},"addresses":{"b":1}}')
    expect(await code(await setup({ file: path, totalDaily: 1 }).say())).toBe('daily-budget')
  })

  it('is never silently thrown away', () => {
    const path = file()
    writeFileSync(path, '{"day":')
    expect(() => setup({ file: path })).toThrow('damaged')
  })
})

describe('settings', () => {
  it('refuses a limit that is not a number', () => {
    expect(() => configFromEnv({ TOTAL_DAILY_LIMIT: 'lots' })).toThrow('TOTAL_DAILY_LIMIT')
  })
})
