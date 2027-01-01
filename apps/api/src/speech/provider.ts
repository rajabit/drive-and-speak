import type { AnswerResult, Line, PronunciationResult, SpokenPrompt } from '@ds/contracts'

export type Recording = { bytes: Uint8Array; mimeType: string }
export type LineScore = PronunciationResult
export type AnswerScore = AnswerResult
/** Who is paid for a score, by the names in the LinguaCulture app's price list. */
export type Driver = 'gemini' | 'speechsuper' | 'fake'

/** Called when no service had to be asked, so that the learner is not charged either. */
export type OnFree = () => void

/** Scores a recording of a known line, word by word. */
export type PronunciationScorer = (
  recording: Uint8Array,
  line: Line,
  onFree?: OnFree,
) => Promise<LineScore>

/** Scores recordings. The rest of the API does not know which services are behind it. */
export interface SpeechProvider {
  readonly kind: 'live' | 'fake'
  /** Who gives the scores, for the line the server prints when it starts. */
  readonly by: string
  readonly drivers: { lines: Driver; answers: Driver }
  /** A recording with no voice in it scores 0 for every word. */
  scorePronunciation(audio: Recording, line: Line, onFree?: OnFree): Promise<LineScore>
  /** `plate` is the number plate shown on screen, when the prompt asks the learner to read one. */
  gradeAnswer(
    audio: Recording,
    prompt: SpokenPrompt,
    plate?: string,
    onFree?: OnFree,
  ): Promise<AnswerScore>
}

/**
 * The only error a provider throws. Its message ends up in the server log, so it never holds
 * anything the learner said.
 */
export class SpeechFailure extends Error {
  constructor(
    readonly code: 'bad-request' | 'provider-failed',
    message: string,
  ) {
    super(message)
  }
}
