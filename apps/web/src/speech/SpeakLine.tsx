import type { PronunciationResult } from '@ds/contracts'
import { defineStrings, useLocale } from '../ui/locale'
import { scorePronunciation } from './api'
import { Tick, Warning } from './marks'
import { SpeechControls } from './SpeechControls'
import { SOUND_TIPS } from './sounds'
import { useScoredRecording } from './useScoredRecording'

const useStrings = defineStrings({
  speak: { fa: 'تکرار کنید', en: 'Speak' },
  again: { fa: 'یک بار دیگر بگویید', en: 'Say it again' },
  allGood: { fa: 'همه کلمه‌ها واضح بودند.', en: 'Every word was clear.' },
  someWeak: { fa: 'روی کلمه‌های علامت‌دار کار کنید.', en: 'Work on the marked words.' },
  score: { fa: 'امتیاز', en: 'Score' },
  good: { fa: 'خوب', en: 'good' },
  weak: { fa: 'نیاز به تمرین', en: 'needs work' },
  sound: { fa: 'این صدا را تمرین کنید:', en: 'Practise this sound:' },
  inWord: { fa: 'در کلمه', en: 'in' },
})

/** SpeechSuper calls 70 and up "good, intelligible". */
const GOOD_SCORE = 70
/** Enough for the longest line, and the most that word scoring accepts. */
const MAX_SECONDS = 20

type Props = { lineId: string; onScored?(result: PronunciationResult): void }

/** The learner repeats a line and sees how well each word was pronounced. */
export function SpeakLine(props: Props) {
  // A new line starts afresh, without the score of the one before.
  return <OneLine key={props.lineId} {...props} />
}

function OneLine({ lineId, onScored }: Props) {
  const t = useStrings()
  const speech = useScoredRecording({
    maxSeconds: MAX_SECONDS,
    score: (audio) => scorePronunciation(lineId, audio),
    onScored,
  })
  return (
    <SpeechControls speech={speech} label={t(speech.result ? 'again' : 'speak')}>
      {speech.result && <LineResult result={speech.result} />}
    </SpeechControls>
  )
}

function LineResult({ result }: { result: PronunciationResult }) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const weak = weakestSound(result)
  const allGood = result.words.every((word) => word.score >= GOOD_SCORE)
  return (
    <div className="grid gap-3 rounded-plate bg-paint p-4">
      <p className="flex flex-wrap justify-between gap-x-4 font-semibold">
        <span>{t(allGood ? 'allGood' : 'someWeak')}</span>
        <span>
          {t('score')} {result.overall.toLocaleString(locale)}
        </span>
      </p>
      <ul dir="ltr" lang="en-GB" className="flex flex-wrap gap-2 font-sans text-xl">
        {result.words.map((word, i) => {
          const good = word.score >= GOOD_SCORE
          return (
            <li
              key={i}
              className={`flex items-center gap-1.5 rounded-plate px-2.5 py-1 ring-2 ring-inset ${
                good ? 'ring-overcast' : 'font-semibold ring-stop'
              }`}
            >
              {good ? <Tick /> : <Warning />}
              {word.text}
              <span className="sr-only" lang={locale}>
                {t(good ? 'good' : 'weak')}
              </span>
            </li>
          )
        })}
      </ul>
      {weak && (
        <div className="grid gap-1">
          <p>
            {t('sound')}{' '}
            <bdi dir="ltr" lang="en-GB" className="font-sans text-xl font-semibold">
              /{weak.ipa}/
            </bdi>{' '}
            {t('inWord')}{' '}
            <bdi dir="ltr" lang="en-GB" className="font-sans font-semibold">
              {weak.word}
            </bdi>
          </p>
          {SOUND_TIPS[weak.ipa] && <p>{SOUND_TIPS[weak.ipa]?.[locale]}</p>}
        </div>
      )}
    </div>
  )
}

/** The one sound worth practising: the lowest score inside a word that needs work. */
export function weakestSound({ words }: PronunciationResult): { ipa: string; word: string } | null {
  const sounds = words
    .filter((word) => word.score < GOOD_SCORE)
    .flatMap((word) => word.phonemes.map((sound) => ({ ...sound, word: word.text })))
    .filter((sound) => sound.score < GOOD_SCORE)
  if (sounds.length === 0) return null
  return sounds.reduce((worst, sound) => (sound.score < worst.score ? sound : worst))
}
