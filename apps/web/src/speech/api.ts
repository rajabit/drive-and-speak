import type { AnswerResult, ApiError, PronunciationResult, SessionResponse } from '@ds/contracts'

/** Longer than the API ever takes, so only a dead connection reaches it. */
const TIMEOUT_MS = 110_000
/** Pauses between tries while every place at the scoring service is taken, as in a full classroom. */
const BUSY_PAUSES_MS = [1000, 2000, 3000, 4000, 5000]

export class SpeechError extends Error {
  constructor(readonly code: ApiError['error']['code'] | 'offline' | 'nothing-heard') {
    super(code)
  }
}

let session: Promise<string> | null = null

async function post<T>(path: string, init: RequestInit): Promise<T> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const response = await fetch(path, { method: 'POST', signal, ...init }).catch(() => {
    throw new SpeechError('offline')
  })
  const body = await response.json().catch(() => null)
  if (response.ok && body) return body
  throw new SpeechError((body as ApiError | null)?.error?.code ?? 'provider-failed')
}

function token(): Promise<string> {
  session ??= post<SessionResponse>('/api/session', {})
    .then((body) => body.token)
    .catch((error) => {
      session = null
      throw error
    })
  return session
}

async function send<T>(path: string, audio: Blob, fields: Record<string, string>): Promise<T> {
  const body = new FormData()
  body.set('audio', audio)
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  const attempt = async () =>
    post<T>(path, { body, headers: { Authorization: `Bearer ${await token()}` } })
  const withSession = () =>
    attempt().catch((error) => {
      if (!failedWith(error, 'no-session')) throw error
      // The session ran out while the page was open; a new one is all it takes.
      session = null
      return attempt()
    })
  for (const pause of BUSY_PAUSES_MS)
    try {
      return await withSession()
    } catch (error) {
      if (!failedWith(error, 'busy')) throw error
      // Not all at the same moment again
      await new Promise((resolve) => setTimeout(resolve, pause * (0.5 + Math.random())))
    }
  return withSession()
}
const failedWith = (error: unknown, code: SpeechError['code']) =>
  error instanceof SpeechError && error.code === code

export async function scorePronunciation(lineId: string, audio: Blob) {
  const result = await send<PronunciationResult>('/api/speech/pronunciation', audio, { lineId })
  if (result.words.every((word) => word.score === 0)) throw new SpeechError('nothing-heard')
  return result
}

export async function scoreAnswer(promptId: string, audio: Blob, plate?: string) {
  const fields = { promptId, ...(plate ? { plate } : {}) }
  const result = await send<AnswerResult>('/api/speech/answer', audio, fields)
  if (result.verdict === 'not-heard') throw new SpeechError('nothing-heard')
  return result
}
