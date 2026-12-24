import { z } from 'zod'
import { type HttpOptions, postForm } from './http'
import { SpeechFailure } from './provider'

export type Transcript = {
  text: string
  /** 0 to 100: how sure the recogniser was of the words it wrote down. */
  clarity: number
}

/** Speech to text for 16-bit mono PCM at 16 kHz. Swap the service by writing another one of these. */
export type Transcriber = (pcm: Buffer) => Promise<Transcript>

const ReplySchema = z.object({
  text: z.string(),
  words: z.array(z.object({ type: z.string(), logprob: z.number().default(0) })),
})

/** ElevenLabs Scribe, the default in the client's own transcriber. */
export function elevenLabs(apiKey: string, http: HttpOptions = {}): Transcriber {
  return (pcm) => {
    const form = new FormData()
    form.set('model_id', 'scribe_v2')
    form.set('file_format', 'pcm_s16le_16')
    form.set('language_code', 'en')
    form.set('tag_audio_events', 'false')
    form.set('file', new Blob([new Uint8Array(pcm)]), 'answer.pcm')
    return postForm(
      {
        service: 'ElevenLabs',
        url: 'https://api.elevenlabs.io/v1/speech-to-text',
        headers: { 'xi-api-key': apiKey },
        form,
        read(body) {
          const reply = ReplySchema.safeParse(body)
          if (!reply.success)
            throw new SpeechFailure(
              'provider-failed',
              'ElevenLabs sent a reply without a transcript',
            )
          return {
            text: reply.data.text.trim(),
            clarity: clarityOf(reply.data.words.filter((word) => word.type === 'word')),
          }
        },
      },
      http,
    )
  }
}

/**
 * Clarity is the recogniser's average confidence: words said clearly are easy to recognise and
 * score near 100, mumbled or badly pronounced ones pull it down. It is a guide to how easily a
 * listener would follow, not a pronunciation mark.
 */
function clarityOf(words: { logprob: number }[]): number {
  if (words.length === 0) return 0
  const sum = words.reduce((total, word) => total + Math.exp(Math.min(0, word.logprob)), 0)
  return Math.round((sum / words.length) * 100)
}
