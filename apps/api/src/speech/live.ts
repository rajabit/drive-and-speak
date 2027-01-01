import { decode, isSilent } from './audio'
import { type Grader, judge } from './grade'
import { gradePlate } from './plate'
import type { AnswerScore, PronunciationScorer, SpeechProvider } from './provider'
import type { Transcriber } from './transcribe'

type Services = Pick<SpeechProvider, 'by' | 'drivers'> & {
  pronunciation: PronunciationScorer
  transcribe: Transcriber
  grade: Grader
}

export function liveSpeech(services: Services): SpeechProvider {
  const { by, drivers, pronunciation, transcribe, grade } = services
  return {
    kind: 'live',
    by,
    drivers,
    scorePronunciation: (audio, line, onFree) => pronunciation(audio.bytes, line, onFree),
    async gradeAnswer(audio, prompt, plate, onFree) {
      const notHeard: AnswerScore = {
        transcript: '',
        verdict: 'not-heard',
        meaning: 0,
        clarity: 0,
        metKeyPointIds: [],
        missedKeyPointIds: prompt.keyPoints.map((point) => point.id),
        feedback: 'We could not hear any words. Move closer to the microphone and try again.',
      }
      const pcm = await decode(audio.bytes)
      if (isSilent(pcm)) {
        onFree?.()
        return notHeard
      }
      const heard = await transcribe(pcm)
      if (!/[\p{L}\p{N}]/u.test(heard.text)) return notHeard
      if (prompt.slot === 'number-plate' && plate) return gradePlate(prompt, plate, heard)
      return judge(prompt, heard, await grade(prompt, heard.text))
    },
  }
}
