import { MAX_AUDIO_SECONDS } from '@ds/contracts'
import { scoreAnswer } from '../../../speech/api'
import { useBlock } from '../../../speech/useBlock'
import { useScoredRecording } from '../../../speech/useScoredRecording'
import type { HudModel } from '../hud/useHud'
import { t } from '../strings'
import { RED, VrSign, WHITE } from './VrSign'

type Props = { speech: NonNullable<HudModel['speech']>; width: number }

/** `SpeakAnswer` for the headset, where the page and its buttons cannot be seen. */
export function VrSpeech({ speech, width }: Props) {
  const { promptId, plate, onScored } = speech
  const recording = useScoredRecording({
    maxSeconds: MAX_AUDIO_SECONDS,
    score: (audio) => scoreAnswer(promptId, audio, plate ?? undefined),
    onScored,
  })
  const { phase, problem, result } = recording
  const busy = phase === 'asking' || phase === 'scoring'
  const block = useBlock()
  // Signing in and the reset time are on the page, which a headset cannot show.
  const blocked = phase === 'idle' ? block : null
  // The learner agrees on the page, where the whole explanation can be read.
  const remark = blocked
    ? t(blocked === 'sign-in' ? 'vrSignIn' : 'vrAllowance')
    : phase === 'consent'
      ? t('consentFirst')
      : problem
        ? t('speechProblem')
        : speech.showFeedback && result?.feedback
  return (
    <>
      {!blocked && (
        <VrSign
          lines={[{ text: `● ${t(busy ? 'sending' : phase === 'recording' ? 'stop' : 'speak')}` }]}
          colours={RED}
          width={width}
          minHeight={0.11}
          anchor="bottom"
          onSelect={busy ? undefined : phase === 'recording' ? recording.stop : recording.start}
        />
      )}
      {remark && (
        <VrSign
          lines={[{ text: remark, size: 0.032 }]}
          colours={WHITE}
          width={width}
          position={[0, 0.14, 0]}
          anchor="bottom"
        />
      )}
    </>
  )
}
