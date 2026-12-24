import { MAX_AUDIO_SECONDS } from '@ds/contracts'
import { scoreAnswer } from '../../../speech/api'
import { useScoredRecording } from '../../../speech/useScoredRecording'
import type { HudModel } from '../hud/useHud'
import { useStrings } from '../strings'
import { RED, VrSign, WHITE } from './VrSign'

type Props = { speech: NonNullable<HudModel['speech']>; width: number; rtl: boolean }

/** `SpeakAnswer` for the headset, where the page and its buttons cannot be seen. */
export function VrSpeech({ speech, width, rtl }: Props) {
  const t = useStrings()
  const { promptId, plate, onScored } = speech
  const recording = useScoredRecording({
    maxSeconds: MAX_AUDIO_SECONDS,
    score: (audio) => scoreAnswer(promptId, audio, plate ?? undefined),
    onScored,
  })
  const { phase, problem, result } = recording
  const busy = phase === 'asking' || phase === 'scoring'
  // The learner agrees on the page, where the whole explanation can be read.
  const remark =
    phase === 'consent'
      ? t('consentFirst')
      : problem
        ? t('speechProblem')
        : speech.showFeedback && result?.feedbackFa
  return (
    <>
      <VrSign
        lines={[
          { text: `● ${t(busy ? 'sending' : phase === 'recording' ? 'stop' : 'speak')}`, rtl },
        ]}
        colours={RED}
        width={width}
        minHeight={0.11}
        anchor="bottom"
        onSelect={busy ? undefined : phase === 'recording' ? recording.stop : recording.start}
      />
      {remark && (
        <VrSign
          lines={[{ text: remark, rtl, size: 0.032 }]}
          colours={WHITE}
          width={width}
          position={[0, 0.14, 0]}
          anchor="bottom"
        />
      )}
    </>
  )
}
