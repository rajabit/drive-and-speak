import { setTimeout as sleep } from 'node:timers/promises'
import { SpeechFailure } from './provider'

/** Tests swap these; the server uses the defaults. */
export type HttpOptions = { fetch?: typeof fetch; timeoutMs?: number }
export const TRY_TIMEOUT_MS = 15_000
const PAUSE_MS = 400

/** The service answered, but with a fault that a second try can clear. */
export class TemporaryFault extends Error {}

type Call<T> = {
  service: string
  url: string
  headers: Record<string, string>
  /** A form, or JSON as text. */
  body: FormData | string
  /** Reads the reply; throws when it is not what the service promises. */
  read(body: unknown): T
}

/** Asks a speech service. Tries once more when the fault looks temporary. */
export async function post<T>(call: Call<T>, options: HttpOptions = {}): Promise<T> {
  try {
    return await tryOnce(call, options)
  } catch (error) {
    if (!(error instanceof TemporaryFault)) throw error
  }
  await sleep(PAUSE_MS)
  try {
    return await tryOnce(call, options)
  } catch (error) {
    if (error instanceof TemporaryFault) throw new SpeechFailure('provider-failed', error.message)
    throw error
  }
}

async function tryOnce<T>(call: Call<T>, options: HttpOptions): Promise<T> {
  const { fetch: send = fetch, timeoutMs = TRY_TIMEOUT_MS } = options
  let response: Response
  let body: unknown
  try {
    response = await send(call.url, {
      method: 'POST',
      headers: call.headers,
      body: call.body,
      signal: AbortSignal.timeout(timeoutMs),
    })
    // Error pages can be plain text; the status says enough about those.
    const text = await response.text()
    body = response.ok ? JSON.parse(text) : null
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'sent a broken reply' : 'could not be reached'
    throw new TemporaryFault(`${call.service} ${reason}`)
  }
  if (!response.ok) {
    const message = `${call.service} answered ${response.status}`
    if (response.status === 408 || response.status === 429 || response.status >= 500)
      throw new TemporaryFault(message)
    throw new SpeechFailure('provider-failed', message)
  }
  return call.read(body)
}
