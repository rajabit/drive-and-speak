import { z } from 'zod'
import { toWav } from './audio'
import { type HttpOptions, post, TemporaryFault } from './http'

export const DEFAULT_MODEL = 'gemini-3.8-flash'
const URL = 'https://generativelanguage.googleapis.com/v1beta/models'

export type GeminiConfig = { apiKey: string; model?: string }
export type Gemini = ReturnType<typeof gemini>
type Part = { text: string } | { inlineData: { mimeType: string; data: string } }

const ReplySchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.literal('STOP'),
        content: z.object({
          parts: z.array(
            z.object({ text: z.string().default(''), thought: z.boolean().default(false) }),
          ),
        }),
      }),
    )
    .min(1),
})

/** Asks Gemini one question and gets back JSON that fits `schema`. */
export function gemini({ apiKey, model = DEFAULT_MODEL }: GeminiConfig, http: HttpOptions = {}) {
  return <T>(schema: z.ZodType<T>, system: string, parts: Part[]): Promise<T> => {
    const { $schema, ...shape } = z.toJSONSchema(schema)
    return post(
      {
        service: 'Gemini',
        url: `${URL}/${encodeURIComponent(model)}:generateContent`,
        headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: shape,
            thinkingConfig: { thinkingLevel: 'LOW' },
            maxOutputTokens: 8192,
          },
        }),
        read(body) {
          const answer = readJson(body)
          const result = schema.safeParse(answer)
          // Not the parser's own message: it can quote the reply, and with it the learner.
          if (!result.success) throw new TemporaryFault('Gemini sent no usable answer')
          return result.data
        },
      },
      http,
    )
  }
}

function readJson(body: unknown): unknown {
  const parts = ReplySchema.safeParse(body).data?.candidates[0]?.content.parts ?? []
  const text = parts.map((part) => (part.thought ? '' : part.text)).join('')
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export const recordingPart = (pcm: Buffer): Part => ({
  inlineData: { mimeType: 'audio/wav', data: toWav(pcm).toString('base64') },
})
