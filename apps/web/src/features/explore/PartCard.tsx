import { vocabularyByPart } from '@ds/content'
import type { PartId } from '@ds/contracts'
import { useProgress } from '../../progress/store'
import { SpeakLine } from '../../speech/SpeakLine'
import { SignInNote } from '../../speech/signInNote'
import { SignPlate } from '../../ui/SignPlate'
import { WordCard } from '../../ui/WordCard'
import { partWord } from '../../ui/words'
import { t } from './strings'

/** The word for one part, in the viewer and in AR. */
export function PartCard({ id, onClose }: { id: PartId; onClose(): void }) {
  const record = useProgress((state) => state.record)
  const word = vocabularyByPart.get(id)
  const close = (
    <button
      type="button"
      onClick={onClose}
      aria-label={t('close')}
      className="grid size-11 place-items-center rounded-plate text-tarmac"
    >
      <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
        <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    </button>
  )
  return word ? (
    <WordCard word={word} close={close}>
      {/* The address does not say which part is open, so it is added for the way back. */}
      <SignInNote value={{ returnTo: `/explore?part=${id}` }}>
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
      </SignInNote>
    </WordCard>
  ) : (
    <div className="relative">
      <SignPlate>
        <h2 className="pe-10 text-3xl">{partWord(id)}</h2>
        <p className="font-normal">{t('soon')}</p>
      </SignPlate>
      <div className="absolute end-2 top-2">{close}</div>
    </div>
  )
}
