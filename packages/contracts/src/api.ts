import { z } from 'zod'

const percent = z.number().min(0).max(100)

export const SessionResponseSchema = z.object({
  token: z.string(),
  /** Scored recordings left today for this visitor. */
  remaining: z.number().int().nonnegative(),
})
export type SessionResponse = z.infer<typeof SessionResponseSchema>

/** multipart/form-data with an `audio` file plus these fields. */
export const PronunciationFieldsSchema = z.object({ lineId: z.string().min(1).max(80) })
export const AnswerFieldsSchema = z.object({
  promptId: z.string().min(1).max(80),
  plate: z
    .string()
    .regex(/^[A-Z]{2}\d{2} [A-Z]{3}$/)
    .optional(),
})

export const PronunciationResultSchema = z.object({
  overall: percent,
  words: z.array(
    z.object({
      text: z.string(),
      score: percent,
      phonemes: z.array(z.object({ ipa: z.string(), score: percent })),
    }),
  ),
  remaining: z.number().int().nonnegative(),
})
export type PronunciationResult = z.infer<typeof PronunciationResultSchema>

export const AnswerResultSchema = z.object({
  transcript: z.string(),
  verdict: z.enum(['correct', 'partly', 'off-topic', 'not-heard']),
  /** How much of the expected meaning was there. */
  meaning: percent,
  clarity: percent,
  metKeyPointIds: z.array(z.string()),
  missedKeyPointIds: z.array(z.string()),
  feedback: z.string(),
  feedbackFa: z.string(),
  remaining: z.number().int().nonnegative(),
})
export type AnswerResult = z.infer<typeof AnswerResultSchema>

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.enum([
      'bad-request',
      'unknown-id',
      'no-session',
      'visitor-limit',
      'daily-budget',
      'provider-failed',
    ]),
    message: z.string(),
  }),
})
export type ApiError = z.infer<typeof ApiErrorSchema>

/**
 * GET  /api/health                 { ok: true, speech: 'live' | 'fake' }
 * POST /api/session                SessionResponse
 * POST /api/speech/pronunciation   PronunciationResult   (Authorization: Bearer <token>)
 * POST /api/speech/answer          AnswerResult          (Authorization: Bearer <token>)
 *
 * The browser sends ids, never reference text or grading rules.
 */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024
export const MAX_AUDIO_SECONDS = 45
