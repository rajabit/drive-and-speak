import { type ReactNode, useEffect, useRef } from 'react'
import { SpeakAnswer } from '../../../speech/SpeakAnswer'
import { Button } from '../../../ui/Button'
import { SignPlate } from '../../../ui/SignPlate'
import type { Choice, HudModel, Notice } from './useHud'

const NOTICE = {
  wrong: { mark: '✗', look: 'bg-stop text-white' },
  right: { mark: '✓', look: 'bg-route text-white' },
  info: { mark: null, look: 'bg-paint text-tarmac' },
}

function NoticeLine({ notice }: { notice: Notice }) {
  const { mark, look } = NOTICE[notice.tone]
  return (
    <div className={`w-fit rounded-plate px-4 py-2 font-semibold ${look}`}>
      {notice.english && (
        <p dir="ltr" lang="en-GB">
          {mark} {notice.english}
        </p>
      )}
      <p>
        {!notice.english && mark} {notice.text}
      </p>
    </div>
  )
}

const CHOICE = {
  open: 'bg-route text-white outline-white enabled:hover:bg-route-deep',
  wrong: 'bg-stop text-white outline-white',
  answer: 'bg-route text-number outline-number',
}

/** One way to go, drawn like a direction sign. */
function ChoiceSign({ choice, ...button }: { choice: Choice; disabled: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      dir="ltr"
      lang="en-GB"
      className={`flex min-h-16 flex-col items-center justify-center rounded-plate px-2.5 py-2.5 text-center text-base leading-tight font-semibold outline-2 -outline-offset-5 disabled:opacity-70 ${CHOICE[choice.state]}`}
      {...button}
    >
      {choice.arrow && (
        <span aria-hidden="true" className="text-2xl leading-none">
          {choice.arrow}
        </span>
      )}
      <span>
        {choice.state === 'wrong' && '✗ '}
        {choice.state === 'answer' && '✓ '}
        {choice.label}
      </span>
      {choice.fa && (
        <span lang="fa" dir="rtl" className="text-sm font-normal">
          {choice.fa}
        </span>
      )}
    </button>
  )
}

/** Scrolls along when its content changes size, so the button to press next is in sight. */
function KeepInView({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const { current } = box
    const list = current?.parentElement
    if (!current || !list) return
    const observer = new ResizeObserver(() => {
      const inner = current.getBoundingClientRect()
      const outer = list.getBoundingClientRect()
      // Something too tall to fit is read from its top.
      list.scrollTop +=
        inner.height > outer.height ? inner.top - outer.top : inner.bottom - outer.bottom
    })
    observer.observe(current)
    return () => observer.disconnect()
  }, [])
  return <div ref={box}>{children}</div>
}

/** Everything that sits on top of the road on a page. The buttons stay put when the rest scrolls. */
export function Hud({ hud }: { hud: HudModel }) {
  const { sign, notice, choices, speech, modelAnswer, actions } = hud
  return (
    <>
      <div className="grid min-h-0 gap-2.5 overflow-y-auto">
        <div aria-live="polite" className="grid gap-2.5">
          {sign && (
            <SignPlate kind={sign.fromSatNav ? 'motorway' : 'local'}>
              <p className="text-xl leading-snug">{sign.text}</p>
              {sign.fa && (
                <p lang="fa" dir="rtl" className="mt-1 font-normal">
                  {sign.fa}
                </p>
              )}
            </SignPlate>
          )}
          {modelAnswer && (
            <SignPlate>
              <p>
                {modelAnswer.text}{' '}
                {modelAnswer.plate && (
                  <span className="rounded-sm bg-number px-2 py-0.5 font-bold whitespace-nowrap">
                    {modelAnswer.plate}
                  </span>
                )}
              </p>
              <p lang="fa" dir="rtl" className="mt-1 font-normal">
                {modelAnswer.fa}
              </p>
            </SignPlate>
          )}
          {notice && <NoticeLine notice={notice} />}
        </div>
        {choices.length > 0 && (
          <div dir="ltr" className="grid grid-cols-3 gap-2">
            {choices.map((choice) => (
              <ChoiceSign
                key={choice.id}
                choice={choice}
                disabled={!hud.canChoose}
                onClick={() => hud.choose(choice.id)}
              />
            ))}
          </div>
        )}
        {speech && (
          <KeepInView key={speech.key}>
            <SpeakAnswer
              promptId={speech.promptId}
              {...(speech.plate && { plate: speech.plate })}
              showFeedback={speech.showFeedback}
              onScored={speech.onScored}
            />
          </KeepInView>
        )}
      </div>
      {actions.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {actions.map((action) => (
            <Button key={action.id} tone={action.main ? 'main' : 'plain'} onClick={action.run}>
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </>
  )
}
