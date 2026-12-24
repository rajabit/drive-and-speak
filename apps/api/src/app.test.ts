import { AnswerResultSchema, PronunciationResultSchema } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { fakeSpeech } from './speech/fake'

const app = createApp(fakeSpeech)
const audio = () => new File([new Uint8Array([1, 2, 3])], 'a.webm', { type: 'audio/webm' })

function post(path: string, fields: Record<string, string | File>) {
  const body = new FormData()
  for (const [name, value] of Object.entries(fields)) body.set(name, value)
  return app.request(`/api/speech/${path}`, { method: 'POST', body })
}

describe('speech API', () => {
  it('scores a line', async () => {
    const response = await post('pronunciation', { audio: audio(), lineId: 'horn-sound' })
    expect(response.status).toBe(200)
    PronunciationResultSchema.parse(await response.json())
  })
  it('grades an answer', async () => {
    const response = await post('answer', { audio: audio(), promptId: 's01-here-for-test' })
    expect(response.status).toBe(200)
    AnswerResultSchema.parse(await response.json())
  })
  it('refuses text it does not know, so nobody can send their own', async () => {
    expect((await post('pronunciation', { audio: audio(), lineId: 'made-up' })).status).toBe(404)
  })
  it('refuses a request with no recording', async () => {
    expect((await post('pronunciation', { lineId: 'horn-sound' })).status).toBe(400)
  })
})
