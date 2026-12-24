import { decode, isSilent } from './audio'
import { type Grader, judge } from './grade'
import { gradePlate } from './plate'
import type { AnswerScore, SpeechProvider } from './provider'
import type { speechSuper } from './speechsuper'
import type { Transcriber } from './transcribe'

type Services = {
  pronunciation: ReturnType<typeof speechSuper>
  transcribe: Transcriber
  grade: Grader
}

export function liveSpeech({ pronunciation, transcribe, grade }: Services): SpeechProvider {
  return {
    kind: 'live',
    scorePronunciation: (audio, line) => pronunciation(audio.bytes, line),
    async gradeAnswer(audio, prompt, plate) {
      const notHeard: AnswerScore = {
        transcript: '',
        verdict: 'not-heard',
        meaning: 0,
        clarity: 0,
        metKeyPointIds: [],
        missedKeyPointIds: prompt.keyPoints.map((point) => point.id),
        feedback: 'We could not hear any words. Move closer to the microphone and try again.',
        feedbackFa: 'صدایی شنیده نشد. به میکروفون نزدیک‌تر شوید و دوباره امتحان کنید.',
      }
      const pcm = await decode(audio.bytes)
      if (isSilent(pcm)) return notHeard
      const heard = await transcribe(pcm)
      if (!/[\p{L}\p{N}]/u.test(heard.text)) return notHeard
      if (prompt.slot === 'number-plate' && plate) return gradePlate(prompt, plate, heard)
      return judge(prompt, heard, await grade(prompt, heard.text))
    },
  }
}
