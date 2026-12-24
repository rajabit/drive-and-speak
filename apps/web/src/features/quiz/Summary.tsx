import { vocabularyByPart } from '@ds/content'
import type { Quiz } from '@ds/contracts'
import { Link } from 'react-router'
import { playLine } from '../../audio/playLine'
import { Button, buttonClass } from '../../ui/Button'
import { SignPlate } from '../../ui/SignPlate'
import { partWord } from '../../ui/words'
import type { Result } from '.'
import { t } from './strings'

type Props = { round: Quiz[]; results: Result[]; onAgain(): void }

export function Summary({ round, results, onAgain }: Props) {
  const right = results.filter((result) => result.first).length
  const revise = [...new Set(round.filter((_, i) => !results[i]?.first).map((q) => q.partId))]

  return (
    <main className="mx-auto flex w-full max-w-xl grow flex-col gap-5 px-4 py-4">
      <SignPlate kind="route" className="!px-6 !py-6 text-center">
        <div>
          <p className="text-6xl font-bold text-number">
            {right}
            <span className="text-2xl text-white">
              {' '}
              {t('outOf')} {round.length}
            </span>
          </p>
          <p className="text-xl">{t('firstTime')}</p>
        </div>
      </SignPlate>
      <p className="text-center text-lg">{t(revise.length ? 'keepGoing' : 'allRight')}</p>

      {revise.length > 0 && (
        <section>
          <h2 className="mb-1 text-lg font-bold">{t('practiseThese')}</h2>
          <ul className="divide-y-2 divide-paint">
            {revise.map((partId) => {
              const word = vocabularyByPart.get(partId)
              return (
                <li key={partId}>
                  <Link
                    to={`/report?word=${partId}`}
                    onClick={() => word && void playLine(word.wordLineId)}
                    className="grid min-h-12 py-2"
                  >
                    <span className="text-xl font-bold underline decoration-motorway underline-offset-4">
                      {partWord(partId)}
                    </span>
                    {word && <span>{word.meaningEn}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="mt-auto flex flex-wrap gap-2">
        <Button className="grow" onClick={onAgain}>
          {t('again')}
        </Button>
        <Link to="/report" className={`${buttonClass('plain')} grow`}>
          {t('report')}
        </Link>
      </div>
    </main>
  )
}
