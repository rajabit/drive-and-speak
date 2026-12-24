import type { PronunciationResult } from '@ds/contracts'
import { Button } from '../ui/Button'
import { defineStrings } from '../ui/locale'
import { scorePronunciation } from './api'
import { useScoredRecording } from './useScoredRecording'

const useStrings = defineStrings({
  speak: { fa: 'تکرار کنید', en: 'Speak' },
  stop: { fa: 'تمام شد', en: 'Done' },
  problem: { fa: 'نشد. دوباره امتحان کنید.', en: "That didn't work. Try again." },
})

type Props = { lineId: string; onScored?(result: PronunciationResult): void }

/** The learner repeats a line and sees how well each word was pronounced. */
export function SpeakLine({ lineId, onScored }: Props) {
  const t = useStrings()
  const speech = useScoredRecording((audio) => scorePronunciation(lineId, audio), onScored)
  return (
    <div>
      <Button tone="record" disabled={speech.busy} onClick={speech.toggle}>
        {t(speech.recording ? 'stop' : 'speak')}
      </Button>
      <output>
        {speech.problem ? t('problem') : speech.result && `${speech.result.overall}%`}
      </output>
    </div>
  )
}
