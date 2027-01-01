import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scorePronunciation } from './api'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const busy = () => reply(503, { error: { code: 'busy', message: '' } })
const scored = { overall: 80, words: [{ text: 'Horn', score: 80, phonemes: [] }] }

/** Answers recordings in turn. */
function api(...replies: (() => Response)[]) {
  const send = vi.fn(async () => (replies.shift() ?? busy)())
  vi.stubGlobal('fetch', send)
  return () => send.mock.calls.length
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('sends a recording again while every place is taken', async () => {
  const tries = api(busy, busy, () => reply(200, scored))
  const result = scorePronunciation('horn', new Blob(['x']))
  await vi.runAllTimersAsync()
  expect(await result).toEqual(scored)
  expect(tries()).toBe(3)
})

it('gives up in the end, and does not repeat other faults', async () => {
  const waiting = api()
  const refused = expect(scorePronunciation('horn', new Blob(['x']))).rejects.toMatchObject({
    code: 'busy',
  })
  await vi.runAllTimersAsync()
  await refused
  expect(waiting()).toBe(6)

  const failed = api(() => reply(502, { error: { code: 'provider-failed', message: '' } }))
  await expect(scorePronunciation('horn', new Blob(['x']))).rejects.toMatchObject({
    code: 'provider-failed',
  })
  expect(failed()).toBe(1)
})

it('says which allowance is used up and when it starts again', async () => {
  const limit = { period: 'weekly', resetsAt: '2027-01-08T10:00:00Z' }
  const tries = api(() => reply(429, { error: { code: 'usage-limit', message: '', ...limit } }))
  await expect(scorePronunciation('horn', new Blob(['x']))).rejects.toMatchObject({
    code: 'usage-limit',
    limit,
  })
  expect(tries()).toBe(1)
})

it('asks to sign in', async () => {
  api(() => reply(401, { error: { code: 'sign-in-required', message: '' } }))
  await expect(scorePronunciation('horn', new Blob(['x']))).rejects.toMatchObject({
    code: 'sign-in-required',
    limit: null,
  })
})
