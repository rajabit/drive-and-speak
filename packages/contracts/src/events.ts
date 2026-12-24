import type { PartId } from './parts'

export type DriveMode = 'learning' | 'test'

/** What each mode allows, straight from the spec's comparison table. */
export const MODE_RULES = {
  learning: {
    subtitles: true,
    replay: true,
    showAnswer: true,
    instantFeedback: true,
  },
  test: {
    subtitles: false,
    replay: false,
    showAnswer: false,
    instantFeedback: false,
  },
} as const satisfies Record<DriveMode, Record<string, boolean>>
export type ModeRules = (typeof MODE_RULES)[DriveMode]

type Base = {
  at: number
  source: 'explore' | 'quiz' | 'drive'
  sceneId?: string
  /** Set while the learner takes the whole test, not while practising one scene. */
  test?: { id: string; mode: DriveMode }
}

/** Everything the report is worked out from. Features only append events. */
export type LearningEvent = Base &
  (
    | { type: 'listened'; itemId: string; correct: boolean; attempt: number }
    | {
        type: 'part-chosen'
        expected: PartId[]
        chosen: PartId
        correct: boolean
        attempt: number
      }
    | { type: 'direction-chosen'; itemId: string; correct: boolean; attempt: number }
    | { type: 'word-answered'; partId: PartId; correct: boolean; attempt: number }
    | { type: 'pronounced'; lineId: string; score: number }
    | { type: 'answered'; promptId: string; meaning: number; clarity: number }
    /** The examiner gave the result. A test that was left halfway never gets this. */
    | { type: 'test-finished' }
  )
/** Distributes over the union so each event keeps its own fields. */
export type NewLearningEvent = LearningEvent extends infer E
  ? E extends LearningEvent
    ? Omit<E, 'at'>
    : never
  : never

export type SkillId = 'listening' | 'vocabulary' | 'pronunciation' | 'instructions'

export type Report = {
  /** null when the learner has not done anything that measures the skill. */
  skills: Record<SkillId, number | null>
  overall: number | null
  passed: boolean
  /** Parts and items worth another look, weakest first. */
  revise: { partIds: PartId[]; itemIds: string[] }
}
