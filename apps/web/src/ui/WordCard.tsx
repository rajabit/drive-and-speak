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

type Props = {
  word: VocabularyItem
  /** A button that puts the card away; it sits in the plate's free corner. */
  close?: ReactNode
  /** Further controls, after the two play buttons. */
  children?: ReactNode
}

/** One word on a sign: name, phonetics, meaning, sentence. */
export function WordCard({ word, close, children }: Props) {
  const t = useStrings()
  const [sentenceId = word.wordLineId] = word.sentenceLineIds
  return (
    <section className="grid gap-3">
      {/* The plate reads left to right in both languages, so its free corner is always the right one. */}
      <div dir="ltr" className="relative">
        <SignPlate>
          <div className={`flex flex-wrap items-baseline gap-x-3 ${close ? 'pe-10' : ''}`}>
            <h2 className="text-3xl leading-tight font-bold wrap-anywhere min-[24rem]:text-4xl">
              {word.word}
            </h2>
            <p className="text-lg font-normal text-kerb">/{word.ipa}/</p>
          </div>
          <p lang="fa" dir="rtl" className="text-end text-xl">
            {word.meaningFa}
          </p>
          <p className="mt-2 text-lg leading-snug font-normal">{line(sentenceId).text}</p>
        </SignPlate>
        {close && <div className="absolute end-2 top-2">{close}</div>}
      </div>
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
