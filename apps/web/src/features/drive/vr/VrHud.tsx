import { MathUtils } from 'three'
import { useLocale } from '../../../ui/locale'
import type { Choice, HudModel, Notice } from '../hud/useHud'
import type { Viewpoint } from '../scene/viewpoint'
import { useStrings } from '../strings'
import {
  BLUE,
  GREEN,
  GREEN_YELLOW,
  RED,
  type SignColours,
  type SignText,
  VrSign,
  WHITE,
} from './VrSign'
import { VrSpeech } from './VrSpeech'

const NOTICE: Record<Notice['tone'], SignColours> = { wrong: RED, right: GREEN, info: WHITE }
const CHOICE: Record<Choice['state'], SignColours> = {
  open: GREEN,
  wrong: RED,
  answer: GREEN_YELLOW,
}

/** Beyond the windscreen, over the bonnet: near enough to read, far enough to be restful. */
const DISTANCE = 1.9
const WIDTH = 1.15
const GAP = 0.03
/** Below the eyes, but above the dashboard and the steering wheel, which would hide a sign. */
const FOOT = -0.1
/** What to press stands on the learner's left, over the middle of the car: the wheel is in front. */
const ASIDE = MathUtils.degToRad(36)

type Props = { viewpoint: Viewpoint; hud: HudModel; onLeave(): void }

/** The page's controls as signs standing in front of the learner. */
export function VrHud({ viewpoint, hud, onLeave }: Props) {
  const t = useStrings()
  const rtl = useLocale((state) => state.locale === 'fa')
  const { sign, notice, modelAnswer, choices, speech, actions } = hud
  const own = (text: string): SignText => ({ text, rtl, size: 0.042 })

  const told: SignText[] = sign
    ? [{ text: sign.text }, ...(sign.fa ? [{ text: sign.fa, rtl: true, light: true }] : [])]
    : []
  if (modelAnswer)
    told.push(
      { text: `${modelAnswer.text} ${modelAnswer.plate ?? ''}`.trim(), size: 0.04 },
      { text: modelAnswer.fa, rtl: true, light: true, size: 0.038 },
    )
  const buttons = [
    ...actions.map(({ id, label, main, run }) => ({ id, label, main, run })),
    { id: 'leave', label: t('leaveVr'), main: false, run: onLeave },
  ]
  const share = (count: number) => (WIDTH - GAP * (count - 1)) / count
  const across = (index: number, count: number) =>
    -WIDTH / 2 + share(count) / 2 + index * (share(count) + GAP)

  return (
    <group
      position={[...viewpoint.position]}
      rotation-y={Math.PI - MathUtils.degToRad(viewpoint.yaw)}
    >
      <group position={[0, 0.1, -DISTANCE]}>
        {told.length > 0 && (
          <VrSign
            lines={told}
            colours={sign?.fromSatNav ? BLUE : WHITE}
            width={WIDTH}
            anchor="bottom"
          />
        )}
        {notice && (
          <VrSign
            lines={[
              ...(notice.english ? [{ text: notice.english, size: 0.042 }] : []),
              own(notice.text),
            ]}
            colours={NOTICE[notice.tone]}
            width={WIDTH}
            position={[0, -GAP, 0]}
          />
        )}
      </group>
      <group rotation-y={ASIDE}>
        <group position={[0, FOOT + 0.14, -DISTANCE]}>
          {choices.map((choice, index) => (
            <VrSign
              key={choice.id}
              lines={[
                { text: `${choice.arrow ?? ''} ${choice.label}`.trim(), size: 0.042 },
                ...(choice.fa ? [{ text: choice.fa, rtl: true, light: true, size: 0.034 }] : []),
              ]}
              colours={CHOICE[choice.state]}
              width={share(choices.length)}
              minHeight={0.15}
              position={[across(index, choices.length), 0, 0]}
              anchor="bottom"
              onSelect={hud.canChoose ? () => hud.choose(choice.id) : undefined}
            />
          ))}
          {speech && <VrSpeech key={speech.key} speech={speech} width={WIDTH / 2} rtl={rtl} />}
        </group>
        <group position={[0, FOOT, -DISTANCE]}>
          {buttons.map(({ id, label, main, run }, index) => (
            <VrSign
              key={id}
              lines={[{ text: label, rtl, size: 0.032 }]}
              colours={main ? GREEN : WHITE}
              width={share(buttons.length)}
              minHeight={0.09}
              position={[across(index, buttons.length), 0, 0]}
              anchor="bottom"
              onSelect={run}
            />
          ))}
        </group>
      </group>
    </group>
  )
}
