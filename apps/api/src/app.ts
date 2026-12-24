import { lines, prompts } from '@ds/content'
import {
  AnswerFieldsSchema,
  type ApiError,
  MAX_AUDIO_BYTES,
  PronunciationFieldsSchema,
} from '@ds/contracts'
import { type Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { SpeechProvider } from './speech/provider'

type Code = ApiError['error']['code']
const STATUS = {
  'bad-request': 400,
  'no-session': 401,
  'unknown-id': 404,
  'visitor-limit': 429,
  'daily-budget': 503,
  'provider-failed': 502,
} as const satisfies Record<Code, number>

const fail = (c: Context, code: Code, message: string) =>
  c.json({ error: { code, message } } satisfies ApiError, STATUS[code])

export function createApp(speech: SpeechProvider) {
  const app = new Hono().basePath('/api')
  app.use(
    '/speech/*',
    bodyLimit({
      maxSize: MAX_AUDIO_BYTES + 4096,
      onError: (c) => fail(c, 'bad-request', 'Recording is too large'),
    }),
  )
  app.onError((error, c) => {
    console.error(error)
    return fail(c, 'provider-failed', 'Could not score this recording')
  })

  app.get('/health', (c) => c.json({ ok: true, speech: speech.kind }))
  // Real tokens and limits live in ./limits; until then everyone gets the same one.
  app.post('/session', (c) => c.json({ token: 'dev', remaining: 60 }))

  app.post('/speech/pronunciation', async (c) => {
    const form = await c.req.parseBody()
    const fields = PronunciationFieldsSchema.safeParse(form)
    if (!fields.success || !(form.audio instanceof File))
      return fail(c, 'bad-request', 'Send an audio file and a lineId')
    const line = lines.get(fields.data.lineId)
    if (!line) return fail(c, 'unknown-id', 'No such line')
    const result = await speech.scorePronunciation(await toRecording(form.audio), line)
    return c.json({ ...result, remaining: 60 })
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
    const result = await speech.gradeAnswer(
      await toRecording(form.audio),
      prompt,
      fields.data.plate,
    )
    return c.json({ ...result, remaining: 60 })
  })

  return app
}

async function toRecording(file: File) {
  return { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: file.type }
}
