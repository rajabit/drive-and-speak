import type { AnswerResult, ApiError, PronunciationResult, SessionResponse } from '@ds/contracts'

export class SpeechError extends Error {
  constructor(readonly code: ApiError['error']['code'] | 'offline') {
    super(code)
  }
}

let session: Promise<string> | null = null

async function post<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, { method: 'POST', ...init }).catch(() => {
    throw new SpeechError('offline')
  })
  if (response.ok) return response.json()
  const body: ApiError | null = await response.json().catch(() => null)
  throw new SpeechError(body?.error.code ?? 'provider-failed')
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
  return post<T>(path, { body, headers: { Authorization: `Bearer ${await token()}` } })
}

export const scorePronunciation = (lineId: string, audio: Blob) =>
  send<PronunciationResult>('/api/speech/pronunciation', audio, { lineId })

export const scoreAnswer = (promptId: string, audio: Blob, plate?: string) =>
  send<AnswerResult>('/api/speech/answer', audio, { promptId, ...(plate ? { plate } : {}) })
