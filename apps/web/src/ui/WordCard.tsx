import { line } from '@ds/content'
import type { VocabularyItem } from '@ds/contracts'
import type { ReactNode } from 'react'
import { playLine } from '../audio/playLine'
import { Button } from './Button'
import { defineStrings } from './locale'
import { SignPlate } from './SignPlate'

const useStrings = defineStrings({
  word: { fa: 'شنیدن کلمه', en: 'Hear the word' },
  sentence: { fa: 'شنیدن جمله', en: 'Hear the sentence' },
})

/** One word on a sign: name, phonetics, meaning, sentence. `children` holds further controls. */
export function WordCard({ word, children }: { word: VocabularyItem; children?: ReactNode }) {
  const t = useStrings()
  const [sentenceId = word.wordLineId] = word.sentenceLineIds
  return (
    <section className="grid gap-3">
      <SignPlate>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-4xl leading-tight font-bold wrap-anywhere">{word.word}</h2>
          <p className="text-lg font-normal text-kerb">/{word.ipa}/</p>
        </div>
        <p lang="fa" dir="rtl" className="text-end text-xl">
          {word.meaningFa}
        </p>
        <p className="mt-2 text-lg leading-snug font-normal">{line(sentenceId).text}</p>
      </SignPlate>
      <div className="flex flex-wrap gap-2">
        <Button tone="plain" onClick={() => playLine(word.wordLineId)}>
          {t('word')}
        </Button>
        <Button tone="plain" onClick={() => playLine(sentenceId)}>
          {t('sentence')}
        </Button>
        {children}
      </div>
    </section>
  )
}
