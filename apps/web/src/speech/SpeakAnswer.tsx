import type { AnswerResult } from '@ds/contracts'
import { Button } from '../ui/Button'
import { defineStrings } from '../ui/locale'
import { scoreAnswer } from './api'
import { useScoredRecording } from './useScoredRecording'

const useStrings = defineStrings({
  speak: { fa: 'پاسخ دهید', en: 'Answer' },
  stop: { fa: 'تمام شد', en: 'Done' },
  problem: { fa: 'نشد. دوباره امتحان کنید.', en: "That didn't work. Try again." },
})

type Props = {
  promptId: string
  /** The number plate on screen, for the eyesight check. */
  plate?: string
  /** Off in Test mode: the learner only sees that the answer was received. */
  showFeedback: boolean
  onScored(result: AnswerResult): void
}

/** The learner answers a question in their own words. */
export function SpeakAnswer({ promptId, plate, showFeedback, onScored }: Props) {
  const t = useStrings()
  const speech = useScoredRecording((audio) => scoreAnswer(promptId, audio, plate), onScored)
  return (
    <div>
      <Button tone="record" disabled={speech.busy} onClick={speech.toggle}>
        {t(speech.recording ? 'stop' : 'speak')}
      </Button>
      <output>{speech.problem ? t('problem') : showFeedback && speech.result?.feedbackFa}</output>
    </div>
  )
}
