import { z } from 'zod'
import { PART_IDS } from './parts'

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
export const PartIdSchema = z.enum(PART_IDS)
export const LevelSchema = z.enum(['A2', 'B1', 'B2'])

/** A sentence the app can say. Its audio is always `/audio/<id>.mp3`. */
export const LineSchema = z.object({
  id,
  speaker: z.enum(['narrator', 'examiner', 'satnav', 'learner']),
  text: z.string().min(1),
  fa: z.string().min(1),
})
export type Line = z.infer<typeof LineSchema>

export const VocabularyItemSchema = z.object({
  partId: PartIdSchema,
  word: z.string().min(1),
  /** British pronunciation, without slashes. */
  ipa: z.string().min(1),
  level: LevelSchema,
  meaningEn: z.string().min(1),
  meaningFa: z.string().min(1),
  /** Line that says the word alone. */
  wordLineId: id,
  /** First sentence is the one shown on the word card. */
  sentenceLineIds: z.array(id).min(2),
  /** Order that makes the car respond, for example "Open the boot." */
  commandLineId: id.optional(),
})
export type VocabularyItem = z.infer<typeof VocabularyItemSchema>

/** What a correct open answer has to say. Graded on meaning, never on wording. */
export const KeyPointSchema = z.object({
  id,
  description: z.string().min(1),
  examples: z.array(z.string()).min(1),
  required: z.boolean(),
})
export type KeyPoint = z.infer<typeof KeyPointSchema>

/** Anything the learner answers aloud. The API looks these up by id. */
export const SpokenPromptSchema = z.object({
  id,
  question: z.string().min(1),
  modelAnswer: z.string().min(1),
  modelAnswerFa: z.string().min(1),
  keyPoints: z.array(KeyPointSchema).min(1),
  /** The learner reads a plate the app generated; it is sent with the recording. */
  slot: z.literal('number-plate').optional(),
})
export type SpokenPrompt = z.infer<typeof SpokenPromptSchema>

export const SafetyQuestionSchema = z.object({
  id,
  kind: z.enum(['tell-me', 'show-me']),
  number: z.number().int().positive(),
  /** Official DVSA wording. */
  lineId: id,
  officialAnswer: z.string().optional(),
  promptId: id.optional(),
  partIds: z.array(PartIdSchema).min(1),
  opensBonnet: z.boolean(),
})
export type SafetyQuestion = z.infer<typeof SafetyQuestionSchema>

const quizBase = { id, level: LevelSchema, partId: PartIdSchema }
export const QuizSchema = z.discriminatedUnion('type', [
  /** Hear or read a name, tap the part. */
  z.object({ ...quizBase, type: z.literal('find-part'), lineId: id }),
  /** Follow an order; the car reacts. */
  z.object({ ...quizBase, type: z.literal('command'), lineId: id }),
  z.object({
    ...quizBase,
    type: z.literal('fill-gap'),
    before: z.string(),
    after: z.string(),
    answer: z.string(),
    distractors: z.array(z.string()).min(2),
    fa: z.string(),
  }),
  z.object({ ...quizBase, type: z.literal('pronounce'), lineId: id }),
  /** A part glows with no label; choose its name. */
  z.object({
    ...quizBase,
    type: z.literal('name-part'),
    distractorPartIds: z.array(PartIdSchema).min(2),
  }),
])
export type Quiz = z.infer<typeof QuizSchema>

export const ClipSchema = z.object({
  id,
  kind: z.enum(['still', 'video']),
  /** Stand-in until real footage exists. */
  placeholder: z.boolean(),
  loop: z.boolean(),
  /** Degrees to turn so the road ahead sits at the car's +Z. Positive looks further right in the picture. */
  yawOffset: z.number(),
  description: z.string(),
})
export type Clip = z.infer<typeof ClipSchema>

const next = id
export const SceneNodeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('say'), lineId: id, next }),
  z.object({ type: z.literal('clip'), clipId: id, waitForEnd: z.boolean(), next }),
  z.object({ type: z.literal('speak'), promptId: id, next }),
  z.object({ type: z.literal('tap-part'), partIds: z.array(PartIdSchema).min(1), next }),
  z.object({
    type: z.literal('choose'),
    lineId: id,
    skill: z.enum(['directions', 'vocabulary', 'conversation']),
    options: z
      .array(
        z.object({
          id,
          label: z.string(),
          labelFa: z.string(),
          correct: z.boolean(),
          /** Where the car goes when this is chosen; falls back to `next`. */
          next: id.optional(),
        }),
      )
      .min(2),
    next,
  }),
  /** One branch per run. Weights are relative. */
  z.object({
    type: z.literal('random'),
    branches: z.array(z.object({ weight: z.number().positive(), next })).min(2),
  }),
  /** Asks one safety question of the given kind. */
  z.object({ type: z.literal('safety-question'), kind: z.enum(['tell-me', 'show-me']), next }),
  /** Splits on the learner's result so far. */
  z.object({ type: z.literal('result'), passed: id, failed: id }),
  z.object({ type: z.literal('end') }),
])
export type SceneNode = z.infer<typeof SceneNodeSchema>

export const SceneSchema = z.object({
  id,
  number: z.number().int().min(1).max(10),
  title: z.string(),
  titleFa: z.string(),
  setting: z.enum(['outside', 'driver-seat']),
  examiner: z.enum(['standing', 'seated', 'absent']),
  start: id,
  nodes: z.record(id, SceneNodeSchema),
})
export type Scene = z.infer<typeof SceneSchema>
