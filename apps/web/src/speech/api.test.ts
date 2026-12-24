import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scorePronunciation } from './api'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const busy = () => reply(503, { error: { code: 'busy', message: '' } })
const scored = { overall: 80, words: [{ text: 'Horn', score: 80, phonemes: [] }], remaining: 5 }

/** Answers recordings in turn, and hands out a session whenever one is asked for. */
function api(...replies: (() => Response)[]) {
  const send = vi.fn(async (path: string) =>
    path === '/api/session'
      ? reply(200, { token: 't', remaining: 5 })
      : (replies.shift() ?? replies.at(-1) ?? busy)(),
  )
  vi.stubGlobal('fetch', send)
  return () => send.mock.calls.filter(([path]) => path !== '/api/session').length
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
