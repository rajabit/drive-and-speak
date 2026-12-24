import type { AnswerResult, Line, PronunciationResult, SpokenPrompt } from '@ds/contracts'

export type Recording = { bytes: Uint8Array; mimeType: string }

/** Scores recordings. The rest of the API does not know which services are behind it. */
export interface SpeechProvider {
  readonly kind: 'live' | 'fake'
  scorePronunciation(audio: Recording, line: Line): Promise<Omit<PronunciationResult, 'remaining'>>
  /** `plate` is the number plate shown on screen, when the prompt asks the learner to read one. */
  gradeAnswer(
    audio: Recording,
    prompt: SpokenPrompt,
    plate?: string,
  ): Promise<Omit<AnswerResult, 'remaining'>>
}
