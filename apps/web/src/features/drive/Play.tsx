import { line, prompts, safetyQuestions, scenes } from '@ds/content'
import { type DriveMode, MODE_RULES, type PartId, type Scene } from '@ds/contracts'
import { useActorRef, useSelector } from '@xstate/react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useProgress } from '../../progress/store'
import { Button } from '../../ui/Button'
import { useLocale } from '../../ui/locale'
import { SignPlate } from '../../ui/SignPlate'
import { startGyroscope, useCountdown, useMicrophoneBlocked, usePageHidden } from './browser'
import { createDriveMachine } from './engine/machine'
import { randomPlate } from './engine/plate'
import {
  nodeOf,
  partsInUse,
  partsOf,
  promptOf,
  questionOf,
  type Run,
  sceneOf,
  upcomingClip,
} from './engine/run'
import { Hud } from './hud/Hud'
import { LPlate } from './hud/LPlate'
import { INCORRECT_LINE, useHud } from './hud/useHud'
import { saveAskedQuestions, saveRun } from './saved'
import type { LookHandle } from './scene/LookAround'
import { Panorama, type ScreenSize } from './scene/Panorama'
import { Stage } from './scene/Stage'
import { chooseViewpoint } from './scene/viewpoint'
import { useStrings } from './strings'
import { useVoice } from './useVoice'
import type { VrKit } from './vr/useVr'

const content = { scenes, questions: safetyQuestions }
const NONE: readonly PartId[] = []
const TITLE_MS = 2400
const CONFIRM_MS = 1300
/** Shows the learner which control they touched, whether or not it was the right one. */
const FLASH_MS = 700

/** Six-thousand-pixel video needs a strong graphics chip; phones and headsets get the smaller file. */
function screenSize(): ScreenSize {
  const touch = matchMedia('(pointer: coarse)').matches
  return !touch && navigator.hardwareConcurrency >= 8 ? 'desktop' : 'phone'
}

type Props = {
  mode: DriveMode
  start: Run
  /** One scene on its own: it is not saved and has no report. */
  practice: boolean
  vr: VrKit | null
  onLeave(): void
  onFinished(run: Run): void
}

export function Play({ mode, start, practice, vr, onLeave, onFinished }: Props) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const rules = MODE_RULES[mode]
  const [machine] = useState(() =>
    createDriveMachine({
      ...content,
      rules,
      random: Math.random,
      now: Date.now,
      record: (event) => useProgress.getState().record(event),
    }),
  )
  const actor = useActorRef(machine, { input: start })
  const { send } = actor
  const state = useSelector(actor, (snapshot) => snapshot.value)
  const run = useSelector(actor, (snapshot) => snapshot.context)

  const scene = sceneOf(run, content)
  const node = nodeOf(run, content)
  const question = questionOf(run, content)
  const promptId = promptOf(run, content)
  const stepKey = `${run.sceneIndex}/${run.nodeId}/${run.questionId}`

  useEffect(() => {
    if (state !== 'finished') {
      if (!practice) saveRun({ mode, run })
      return
    }
    saveAskedQuestions(run.askedIds)
    if (!practice) saveRun(null)
    onFinished(run)
  }, [state, run, mode, practice, onFinished])

  const vrSession = useSyncExternalStore(
    useCallback((changed) => vr?.store.subscribe(changed) ?? (() => {}), [vr]),
    () => vr?.store.getState().session,
  )
  const vrVisibility = useSyncExternalStore(
    useCallback((changed) => vr?.store.subscribe(changed) ?? (() => {}), [vr]),
    () => vr?.store.getState().visibilityState,
  )
  const inVr = vrSession !== undefined
  const pageHidden = usePageHidden()
  const paused = inVr ? vrVisibility === 'hidden' : pageHidden

  // Surroundings
  const [panorama] = useState(() => new Panorama(screenSize()))
  const upcoming = upcomingClip(run, content, state !== 'intro')
  useEffect(() => {
    if (run.clip)
      panorama.show(run.clip.id, run.clip.waitForEnd, () => send({ type: 'CLIP_ENDED' }))
    // Nothing has been shown yet, so the title of the first scene gets its place as background.
    else if (upcoming) panorama.show(upcoming, false, () => {})
  }, [panorama, run.clip, run.clip ? null : upcoming, send])
  useEffect(() => panorama.preload(upcoming), [panorama, upcoming])
  useEffect(() => panorama.setPaused(paused), [panorama, paused])
  useEffect(() => () => panorama.release(), [panorama])

  // Voices
  const [replay, setReplay] = useState({ stepKey: '', count: 0 })
  const replays = replay.stepKey === stepKey ? replay.count : 0
  const saysLine = state === 'saying' || state === 'choosing' || replays > 0
  const spokenId = state === 'correcting' ? INCORRECT_LINE : saysLine ? run.lineId : null
  const request = spokenId
    ? { lineId: spokenId, key: `${stepKey}/${state}/${run.mistakes.length}/${replays}` }
    : null
  const speaking = useVoice(state === 'intro' || state === 'confirming' ? null : request, {
    paused,
    subtitled: rules.subtitles,
    onEnded: () => send({ type: 'LINE_ENDED' }),
  })

  // Car
  const [ready, setReady] = useState(false)
  const carReady = useCallback(() => setReady(true), [])
  const [used, setUsed] = useState<{ partId: PartId } | null>(null)
  const [flash, setFlash] = useState(false)
  useCountdown(flash ? FLASH_MS : null, paused, () => setFlash(false))
  const answers = partsOf(run, content)
  const highlight = useMemo(
    () => (flash && used ? [used.partId] : run.answerShown ? answers : NONE),
    [flash, used, run.answerShown, answers],
  )
  // Only a new scene changes these
  const inUse = useMemo(() => partsInUse(run, content), [scene])
  // Every eyesight check gets a new plate
  const plate = useMemo(() => (readsPlate(scene) ? randomPlate(Math.random) : null), [scene])
  const bonnetOpen = question?.opensBonnet ?? false
  const tapPart = useCallback(
    (partId: PartId) => {
      setUsed({ partId })
      setFlash(true)
      send({ type: 'TAPPED', partId })
    },
    [send],
  )

  // Steps that go on by themselves
  useCountdown(state === 'intro' && ready ? TITLE_MS : null, paused, () =>
    send({ type: 'CONTINUE' }),
  )
  useCountdown(state === 'confirming' ? CONFIRM_MS : null, paused, () => send({ type: 'CONTINUE' }))

  // Controls
  const microphoneBlocked = useMicrophoneBlocked()
  const [unheardAt, setUnheardAt] = useState('')
  const hud = useHud({
    t,
    rules,
    state,
    node,
    stepKey,
    lineId: run.lineId,
    mistakes: run.mistakes,
    answerShown: run.answerShown,
    answered: run.answered,
    unheard: unheardAt === stepKey,
    promptId,
    plate,
    microphoneBlocked,
    send: {
      choose: (optionId) => send({ type: 'CHOSE', optionId }),
      scored(result) {
        // Silence is a microphone problem or a slip, so the learner may say it again.
        const heard = result.verdict !== 'not-heard'
        setUnheardAt(heard ? '' : stepKey)
        if (heard) send({ type: 'ANSWERED', result })
      },
      showAnswer: () => send({ type: 'SHOW_ANSWER' }),
      next: () => send({ type: 'CONTINUE' }),
      skip: () => send({ type: 'SKIPPED', missed: !rules.instantFeedback && !microphoneBlocked }),
      replay: () =>
        setReplay((last) => ({
          stepKey,
          count: last.stepKey === stepKey ? last.count + 1 : 1,
        })),
    },
  })

  const look = useRef<LookHandle>(null)
  const [gyroscope, setGyroscope] = useState(false)
  const [canTurnPhone, setCanTurnPhone] = useState(
    () => 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches,
  )
  async function toggleGyroscope() {
    if (gyroscope) return setGyroscope(false)
    const works = await startGyroscope()
    setGyroscope(works)
    setCanTurnPhone(works)
  }

  const count = (value: number) => value.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-GB')
  const small = 'min-h-11 px-3 py-1.5 text-base'

  return (
    <div className="fixed inset-0 overflow-hidden bg-overcast">
      <div className="absolute inset-0">
        <Stage
          look={look}
          panorama={panorama}
          playsVideo={panorama.playsVideo(run.clip?.id)}
          view={chooseViewpoint(scene.setting, {
            readsPlate: plate !== null,
            opensBonnet: bonnetOpen,
          })}
          gyroscope={gyroscope}
          examiner={scene.examiner}
          examinerSpeaks={speaking && isExaminer(spokenId)}
          highlight={highlight}
          used={used}
          inUse={inUse}
          bonnetOpen={bonnetOpen}
          plate={plate}
          onReady={carReady}
          onPart={state === 'tapping' ? tapPart : undefined}
          vr={vr}
          inVr={inVr}
          hud={hud}
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] *:pointer-events-auto">
        <Button tone="plain" className={small} onClick={onLeave}>
          {t('leave')}
        </Button>
        <p className="rounded-plate bg-paint px-3 py-2.5 leading-snug font-semibold">
          {t('scene')} {count(scene.number)} {t('of')} {count(scenes.length)}
        </p>
        <span className="grow" />
        {rules.instantFeedback && <LPlate label={t('learnerPlate')} />}
      </header>

      <div className="pointer-events-none absolute end-3 top-18 grid justify-items-end gap-2 *:pointer-events-auto">
        {vr && !inVr && (
          <Button tone="plain" className={small} onClick={() => vr.store.enterVR().catch(() => {})}>
            {t('enterVr')}
          </Button>
        )}
        {canTurnPhone && (
          <Button tone="plain" className={small} onClick={toggleGyroscope}>
            {t(gyroscope ? 'lookWithFinger' : 'lookWithPhone')}
          </Button>
        )}
        <Button tone="plain" className={small} onClick={() => look.current?.recentre()}>
          {t('recentre')}
        </Button>
      </div>

      {!inVr && (
        <div className="absolute inset-x-0 bottom-0 max-h-[60dvh] overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:right-auto md:bottom-3 md:left-3 md:max-h-[80dvh] md:w-100">
          {state === 'intro' ? (
            <SignPlate kind="route">
              <h1 className="text-2xl">{scene.title}</h1>
              <p lang="fa" dir="rtl" className="mt-1 font-normal">
                {scene.titleFa}
              </p>
              {!ready && (
                <p dir="auto" className="mt-2 text-base font-normal">
                  {t('loading')}
                </p>
              )}
            </SignPlate>
          ) : (
            // Leaving the page stops a recording, so nothing is recorded that nobody sees.
            !paused && <Hud hud={hud} />
          )}
        </div>
      )}
    </div>
  )
}

const readsPlate = (scene: Scene) =>
  Object.values(scene.nodes).some(
    (node) => node.type === 'speak' && prompts.get(node.promptId)?.slot === 'number-plate',
  )
const isExaminer = (lineId: string | null) => lineId !== null && line(lineId).speaker === 'examiner'
