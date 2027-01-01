import { z } from 'zod'

const percent = z.number().min(0).max(100)

const UsagePeriodSchema = z.object({
  /** How much of the allowance is used; null when nothing limits this period. */
  percent: percent.nullable(),
  /** ISO date and time; null while nothing has been used. */
  resetsAt: z.string().nullable(),
})

/** The learner's one AI allowance, shared with the LinguaCulture website. */
export const UsageSchema = z.object({
  /** False: usage is measured, but nobody is refused. */
  enforced: z.boolean(),
  unlimited: z.boolean(),
  weekly: UsagePeriodSchema,
  monthly: UsagePeriodSchema,
})
export type Usage = z.infer<typeof UsageSchema>

export const SessionResponseSchema = z.object({
  /** The visitor has to sign in before speech is scored. Never for made-up scores: they are free. */
  needsSignIn: z.boolean(),
  /** Who is signed in. */
  account: z.object({ name: z.string() }).nullable(),
  /** Null without an account. */
  usage: UsageSchema.nullable(),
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
})
export type AnswerResult = z.infer<typeof AnswerResultSchema>

export const ApiErrorSchema = z.object({
  error: z.discriminatedUnion('code', [
    z.object({
      code: z.enum([
        'bad-request',
        'unknown-id',
        /** Scoring speech costs money, so it needs a LinguaCulture account. */
        'sign-in-required',
        /** Everyone together has had today's share. */
        'daily-budget',
        /** Every place is taken right now; the same request can be sent again. */
        'busy',
        'provider-failed',
      ]),
      message: z.string(),
    }),
    z.object({
      /** This learner's allowance is used up until `resetsAt`. */
      code: z.literal('usage-limit'),
      message: z.string(),
      period: z.enum(['weekly', 'monthly']),
      /** ISO date and time. */
      resetsAt: z.string(),
    }),
  ]),
})
export type ApiError = z.infer<typeof ApiErrorSchema>

/**
 * GET  /api/health                 { ok: true, speech: 'live' | 'fake' }
 * GET  /api/session                SessionResponse
 * POST /api/speech/pronunciation   PronunciationResult
 * POST /api/speech/answer          AnswerResult
 *
 * Signing in, only when scores are real. The sign-in is kept in a cookie that scripts cannot read.
 * GET  /api/auth/start?return=/x   open this address in the browser; comes back to /x
 * GET  /api/auth/callback          the website sends the browser here; on failure the learner
 *                                  lands on /x?sign-in=failed
 * POST /api/auth/sign-out          204
 *
 * The browser sends ids, never reference text or grading rules.
 */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024
export const MAX_AUDIO_SECONDS = 45
