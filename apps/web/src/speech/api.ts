import type { AnswerResult, ApiError, PronunciationResult } from '@ds/contracts'

/** Longer than the API ever takes, so only a dead connection reaches it. */
const TIMEOUT_MS = 110_000
/** Pauses between tries while every place at the scoring service is taken, as in a full classroom. */
const BUSY_PAUSES_MS = [1000, 2000, 3000, 4000, 5000]

type Refusal = ApiError['error']
type UsageLimit = Extract<Refusal, { code: 'usage-limit' }>

export class SpeechError extends Error {
  /** For `usage-limit`: which allowance is used up, and when it starts again. */
  readonly limit: Pick<UsageLimit, 'period' | 'resetsAt'> | null

  constructor(
    readonly code: Refusal['code'] | 'offline' | 'nothing-heard',
    refusal?: Refusal,
  ) {
    super(code)
    this.limit = refusal?.code === 'usage-limit' ? refusal : null
  }
}

async function post<T>(path: string, init: RequestInit): Promise<T> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const response = await fetch(path, { method: 'POST', signal, ...init }).catch(() => {
    throw new SpeechError('offline')
  })
  const body = await response.json().catch(() => null)
  if (response.ok && body) return body
  const refusal = (body as ApiError | null)?.error
  throw new SpeechError(refusal?.code ?? 'provider-failed', refusal)
}

async function send<T>(path: string, audio: Blob, fields: Record<string, string>): Promise<T> {
  const body = new FormData()
  body.set('audio', audio)
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  // The browser adds the cookie that says who is signed in.
  const attempt = () => post<T>(path, { body })
  for (const pause of BUSY_PAUSES_MS)
    try {
      return await attempt()
    } catch (error) {
      if (!(error instanceof SpeechError) || error.code !== 'busy') throw error
      // Not all at the same moment again
      await new Promise((resolve) => setTimeout(resolve, pause * (0.5 + Math.random())))
    }
  return attempt()
}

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
