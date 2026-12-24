import { scoreAnswer } from '../../../speech/api'
import { useScoredRecording } from '../../../speech/useScoredRecording'
import type { HudModel } from '../hud/useHud'
import { useStrings } from '../strings'
import { RED, VrSign, WHITE } from './VrSign'

type Props = {
  speech: NonNullable<HudModel['speech']>
  width: number
  rtl: boolean
}

/** `SpeakAnswer` for the headset, where the page and its buttons cannot be seen. */
export function VrSpeech({ speech, width, rtl }: Props) {
  const t = useStrings()
  const { promptId, plate, onScored } = speech
  const recording = useScoredRecording(
    (audio) => scoreAnswer(promptId, audio, plate ?? undefined),
    onScored,
  )
  const label = recording.busy ? 'sending' : recording.recording ? 'stop' : 'speak'
  const remark = recording.problem
    ? t('speechProblem')
    : speech.showFeedback && recording.result?.feedbackFa
  return (
    <>
      <VrSign
        lines={[{ text: `● ${t(label)}`, rtl }]}
        colours={RED}
        width={width}
        minHeight={0.11}
        onSelect={recording.busy ? undefined : recording.toggle}
      />
      {remark && (
        <VrSign
          lines={[{ text: remark, rtl, size: 0.032 }]}
          colours={WHITE}
          width={width}
          position={[0, -0.12, 0]}
        />
      )}
    </>
  )
}
