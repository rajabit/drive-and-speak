import { line, vocabularyByPart } from '@ds/content'
import { type PartId, partSpec, type Quiz } from '@ds/contracts'
import { PASS_MARK } from '@ds/scoring'
import { useEffect, useMemo, useRef, useState } from 'react'
import { playLine, stopLine } from '../../audio/playLine'
import type { Car } from '../../car/Car'
import { useProgress } from '../../progress/store'
import { SpeakLine } from '../../speech/SpeakLine'
import { SignInNote } from '../../speech/signInNote'
import { Button } from '../../ui/Button'
import { KeepFocus } from '../../ui/KeepFocus'
import { PartChoice } from '../../ui/PartChoice'
import { ProgressMarker, type StepState } from '../../ui/ProgressMarker'
import { SignPlate } from '../../ui/SignPlate'
import { partWord } from '../../ui/words'
import type { Result } from '.'
import { choicesFor } from './round'
import Stage from './Stage'
import { t } from './strings'

const PROMPTS = {
  'find-part': 'findPart',
  command: 'command',
  'fill-gap': 'fillGap',
  pronounce: 'pronounce',
  'name-part': 'namePart',
} as const

type Answer = {
  attempt: number
  wrong: string[]
  solved: boolean
  /** Words of a spoken order, asked for before answering. */
  revealed: boolean
}
const FRESH: Answer = { attempt: 1, wrong: [], solved: false, revealed: false }

const isTapped = (quiz: Quiz) => quiz.type === 'find-part' || quiz.type === 'command'

function Choices({
  quiz,
  choices,
  answer,
  onChoose,
}: {
  quiz: Quiz
  choices: string[]
  answer: Answer
  onChoose(choice: string): void
}) {
  const correct = quiz.type === 'fill-gap' ? quiz.answer : quiz.partId
  const shown = answer.solved || answer.wrong.length > 0
  return (
    <ul className="flex flex-wrap gap-2">
      {choices.map((choice) => {
        const isAnswer = shown && choice === correct
        const isWrong = answer.wrong.includes(choice)
        return (
          // Never narrower than its longest word: a split word cannot be read.
          <li key={choice} className="grid min-w-fit grow basis-24">
            <Button
              tone="plain"
              // Not `disabled`, which would throw the keyboard out of the list.
              aria-disabled={isWrong || answer.solved}
              onClick={() => !isWrong && !answer.solved && onChoose(choice)}
              // Struck-out choices stay readable: a line and a word say it, not fading.
              className={`flex-col !gap-0 !px-3 aria-disabled:cursor-default ${isAnswer ? '!bg-route !text-white !ring-route' : isWrong ? '!text-stop line-through !ring-stop' : answer.solved ? '!text-kerb !ring-kerb' : ''}`}
            >
              <span>{quiz.type === 'name-part' ? partWord(choice as PartId) : choice}</span>
              {(isAnswer || isWrong) && (
                <span className="text-sm font-normal">
                  <span aria-hidden="true">{isAnswer ? '✓ ' : '✗ '}</span>
                  {t(isAnswer ? 'answerTag' : 'wrongTag')}
                </span>
              )}
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

export function Round({ round, onDone }: { round: Quiz[]; onDone(results: Result[]): void }) {
  const record = useProgress((state) => state.record)
  const car = useRef<Car>(null)
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState<Answer>(FRESH)
  const [results, setResults] = useState<Result[]>([])
  const quiz = round[index] as Quiz
  const word = vocabularyByPart.get(quiz.partId)
  const choices = useMemo(() => choicesFor(quiz), [quiz])
  const missed = answer.wrong.length > 0
  const lineId = 'lineId' in quiz ? quiz.lineId : null
  const { zone } = partSpec(quiz.partId)

  useEffect(() => {
    if (lineId) void playLine(lineId)
    return stopLine
  }, [lineId])

  const glowing =
    quiz.type === 'name-part' ||
    quiz.type === 'pronounce' ||
    (isTapped(quiz) && (missed || answer.solved)) ||
    (quiz.type === 'fill-gap' && answer.solved)
  const highlight = useMemo(() => (glowing ? [quiz.partId] : []), [glowing, quiz])

  const asked = useMemo(() => [quiz.partId], [quiz])

  /** Marks a try. `choice` is what to strike out if it was wrong. */
  function mark(correct: boolean, choice: string) {
    setAnswer((a) =>
      correct
        ? { ...a, solved: true }
        : { ...a, attempt: a.attempt + 1, wrong: [...a.wrong, choice] },
    )
  }

  function tap(chosen: PartId) {
    const correct = chosen === quiz.partId
    const attempt = answer.attempt
    const source = 'quiz' as const
    record({ type: 'part-chosen', expected: [quiz.partId], chosen, correct, attempt, source })
    if (quiz.type === 'command') {
      record({ type: 'direction-chosen', itemId: quiz.lineId, correct, attempt, source })
      // Only a first try, before any words are shown, says something about their listening.
      if (!answer.revealed && attempt === 1)
        record({ type: 'listened', itemId: quiz.lineId, correct, attempt, source })
    }
    if (correct) {
      // `use` toggles, and showing the answer may already have lit this part's lamps.
      for (const light of partSpec(chosen).lights ?? []) car.current?.setLight(light, 'off')
      car.current?.use(chosen)
    }
    mark(correct, chosen)
  }

  function choose(choice: string) {
    const correct = choice === (quiz.type === 'fill-gap' ? quiz.answer : quiz.partId)
    record({
      type: 'word-answered',
      partId: quiz.partId,
      correct,
      attempt: answer.attempt,
      source: 'quiz',
    })
    if (correct && word) void playLine(word.wordLineId)
    mark(correct, choice)
  }

  function spoken(score: number) {
    if (quiz.type !== 'pronounce') return
    record({ type: 'pronounced', lineId: quiz.lineId, score, source: 'quiz' })
    if (score >= PASS_MARK) setAnswer((a) => ({ ...a, solved: true }))
    else setAnswer((a) => ({ ...a, attempt: a.attempt + 1, wrong: ['said'] }))
  }

  function next() {
    const all = [...results, { quizId: quiz.id, first: answer.solved && !missed }]
    if (index + 1 === round.length) return onDone(all)
    setResults(all)
    setIndex(index + 1)
    setAnswer(FRESH)
  }

  const steps: StepState[] = round.map((_, i) => {
    if (i === index) return 'current'
    const result = results[i]
    if (!result) return 'ahead'
    return result.first ? 'done' : 'missed'
  })
  const wordsHidden = quiz.type === 'command' && !answer.revealed && !answer.solved && !missed
  const lastTapped = isTapped(quiz) ? (answer.wrong.at(-1) as PartId | undefined) : undefined
  // A pronunciation try below the mark may still be left behind.
  const canMoveOn = answer.solved || (quiz.type === 'pronounce' && missed)

  return (
    <main className="flex min-h-0 grow flex-col lg:grid lg:grid-cols-[minmax(24rem,30rem)_1fr] lg:gap-4 lg:px-4 lg:pb-4">
      <div
        className={`relative flex grow flex-col lg:order-2 lg:min-h-0 ${isTapped(quiz) || quiz.type === 'name-part' ? 'min-h-[34dvh]' : 'min-h-[14dvh]'}`}
      >
        <div className="absolute inset-0 touch-none">
          <Stage
            car={car}
            questionId={`${index}:${quiz.id}`}
            part={quiz.partId}
            aim={quiz.type === 'name-part' || quiz.type === 'pronounce' || glowing}
            highlight={highlight}
            wanted={asked}
            onPartTap={isTapped(quiz) && !answer.solved ? tap : undefined}
          />
        </div>
        {isTapped(quiz) && !answer.solved && (
          <p className="pointer-events-none absolute inset-x-0 bottom-1 px-4 text-center text-sm font-semibold">
            <span className="rounded-full bg-paint/85 px-3 py-0.5">
              {t(zone === 'interior' ? 'dragSeat' : 'dragCar')}
            </span>
          </p>
        )}
      </div>

      <KeepFocus
        label={t(PROMPTS[quiz.type])}
        step={quiz.id}
        className="flex shrink-0 flex-col gap-3 px-4 pt-2 lg:order-1 lg:min-h-0 lg:overflow-y-auto lg:px-0 lg:pt-0"
      >
        <ProgressMarker current={index + 1} steps={steps} />
        <h2 className="text-lg font-semibold">{t(PROMPTS[quiz.type])}</h2>

        {quiz.type !== 'name-part' && !wordsHidden && (
          <SignPlate>
            {quiz.type === 'fill-gap' ? (
              <p className="text-xl leading-relaxed sm:text-2xl">
                {quiz.before}
                {answer.solved ? (
                  <strong className="border-b-4 border-route text-2xl sm:text-3xl">
                    {quiz.answer}
                  </strong>
                ) : (
                  <span className="inline-block w-24 border-b-4 border-tarmac align-baseline">
                    <span className="sr-only">{t('blank')}</span>
                  </span>
                )}
                {quiz.after}
              </p>
            ) : (
              <p className="text-xl leading-snug sm:text-3xl">{line(quiz.lineId).text}</p>
            )}
            {/* The meaning gives the missing word away, so it waits for a try. */}
            {(answer.solved ||
              (quiz.type === 'fill-gap' && missed) ||
              quiz.type === 'pronounce') && (
              <p className="mt-2 text-lg leading-snug font-normal">
                {vocabularyByPart.get(quiz.partId)?.meaningEn}
              </p>
            )}
          </SignPlate>
        )}

        {choices.length > 0 && (
          <Choices quiz={quiz} choices={choices} answer={answer} onChoose={choose} />
        )}

        {isTapped(quiz) && !answer.solved && (
          <PartChoice key={quiz.id} right={asked} onChoose={tap} />
        )}

        {quiz.type === 'pronounce' && (
          <div
            key={quiz.id}
            className="[&_button]:w-full [&_output]:block [&_output]:text-center [&_output]:text-2xl [&_output]:font-bold"
          >
            <SignInNote value={{ note: t('roundLost') }}>
              <SpeakLine lineId={quiz.lineId} onScored={(result) => spoken(result.overall)} />
            </SignInNote>
          </div>
        )}

        <div role="status" className="font-semibold">
          {answer.solved ? (
            <p className="text-lg text-route">
              <span aria-hidden="true">✓ </span>
              {t(quiz.type === 'pronounce' ? 'wellSaid' : 'right')}
            </p>
          ) : (
            missed && (
              <div className="text-stop">
                <p>
                  <span aria-hidden="true">✗ </span>
                  {quiz.type === 'pronounce' ? (
                    t('sayAgain')
                  ) : (
                    <>
                      {t('wrong')}{' '}
                      <span>{quiz.type === 'fill-gap' ? quiz.answer : partWord(quiz.partId)}</span>
                    </>
                  )}
                </p>
                {lastTapped && (
                  <p className="font-normal text-tarmac">
                    {t('youTapped')} <span>{partWord(lastTapped)}</span>
                    {'. '}
                    {t('tapShown')}
                  </p>
                )}
                {choices.length > 0 && (
                  <p className="font-normal text-tarmac">{t('chooseAgain')}</p>
                )}
              </div>
            )
          )}
        </div>

        {/* Stays in reach however long the sentence above it is. */}
        <div className="sticky bottom-0 flex flex-wrap gap-2 bg-overcast pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] lg:pb-1">
          {lineId && (
            <Button tone="plain" onClick={() => playLine(lineId)}>
              {t('listen')}
            </Button>
          )}
          {wordsHidden && (
            <Button tone="plain" onClick={() => setAnswer((a) => ({ ...a, revealed: true }))}>
              {t('showWords')}
            </Button>
          )}
          {canMoveOn ? (
            <Button className="grow" onClick={next}>
              {t(index + 1 === round.length ? 'finish' : 'next')}
            </Button>
          ) : (
            <button
              type="button"
              onClick={next}
              className="ms-auto min-h-11 cursor-pointer px-2 text-kerb underline underline-offset-4"
            >
              {t('skip')}
            </button>
          )}
        </div>
      </KeepFocus>
    </main>
  )
}
