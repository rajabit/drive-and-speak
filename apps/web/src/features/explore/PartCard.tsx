import { vocabularyByPart } from '@ds/content'
import type { PartId } from '@ds/contracts'
import { useProgress } from '../../progress/store'
import { SpeakLine } from '../../speech/SpeakLine'
import { useLocale } from '../../ui/locale'
import { SignPlate } from '../../ui/SignPlate'
import { WordCard } from '../../ui/WordCard'
import { partName } from './partName'
import { useStrings } from './strings'

/** The word for one part, in the viewer and in AR. */
export function PartCard({ id, onClose }: { id: PartId; onClose(): void }) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const record = useProgress((state) => state.record)
  const word = vocabularyByPart.get(id)
  return (
    <div className="relative [&_h2]:pr-10">
      {word ? (
        <WordCard word={word}>
          <SpeakLine
            key={id}
            lineId={word.wordLineId}
            onScored={({ overall }) =>
              record({
                type: 'pronounced',
                source: 'explore',
                lineId: word.wordLineId,
                score: overall,
              })
            }
          />
        </WordCard>
      ) : (
        <SignPlate>
          <h2 className="text-3xl">{partName(id)}</h2>
          <p lang={locale} dir={locale === 'fa' ? 'rtl' : 'ltr'} className="font-normal">
            {t('soon')}
          </p>
        </SignPlate>
      )}
      {/* The plate reads left to right in both languages, so its free corner is always the right one. */}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        className="absolute top-2 right-2 grid size-11 place-items-center rounded-plate text-tarmac"
      >
        <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
          <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.5" />
        </svg>
      </button>
    </div>
  )
}
