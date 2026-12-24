import { quizzes } from '@ds/content'
import { useState } from 'react'
import { useProgress } from '../../progress/store'
import { LPlate } from '../../ui/LPlate'
import { Page } from '../../ui/Page'
import { Round } from './Round'
import { pickRound } from './round'
import { Summary } from './Summary'
import { useStrings } from './strings'

export type Result = { quizId: string; first: boolean }

function Session({ onAgain }: { onAgain(): void }) {
  // Picked once: answers recorded during the round must not reshuffle it.
  const [round] = useState(() => pickRound(quizzes, useProgress.getState().events))
  const [results, setResults] = useState<Result[] | null>(null)
  const t = useStrings()
  if (round.length === 0) return <p className="p-6 text-center">{t('empty')}</p>
  return results ? (
    <Summary round={round} results={results} onAgain={onAgain} />
  ) : (
    <Round round={round} onDone={setResults} />
  )
}

export default function Quiz() {
  const t = useStrings()
  const loaded = useProgress((state) => state.loaded)
  const [number, setNumber] = useState(0)
  return (
    <Page title={t('title')} aside={<LPlate />}>
      {loaded ? (
        <Session key={number} onAgain={() => setNumber((n) => n + 1)} />
      ) : (
        <p className="p-6 text-center">{t('loading')}</p>
      )}
    </Page>
  )
}
