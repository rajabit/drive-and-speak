import { vocabulary, vocabularyByPart } from '@ds/content'
import { type PartId, partSpec } from '@ds/contracts'
import { useState } from 'react'
import { Button } from './Button'
import { shuffle } from './shuffle'
import { defineStrings } from './strings'

const t = defineStrings({
  open: 'Choose from a list',
  close: 'Hide the list',
  list: 'Which one is it?',
})

const OTHERS = 3
/** Who opens the list once needs it for the next question too. */
let staysOpen = false

/** One right part and some others from the same area of the car, in a random order. */
export function partChoices(right: readonly PartId[], random?: () => number): PartId[] {
  const [answer] = right
  if (!answer) return []
  const { zone } = partSpec(answer)
  const others = vocabulary
    .map(({ partId }) => partId)
    .filter((id) => partSpec(id).zone === zone && !right.includes(id))
  return shuffle([answer, ...shuffle(others, random).slice(0, OTHERS)], random)
}

type Props = { right: readonly PartId[]; onChoose(id: PartId): void }

/**
 * The other way to answer "tap the part", for learners who cannot see the car or point at it.
 * It says what each part does, not its name: understanding the word is still the question.
 */
export function PartChoice({ right, onChoose }: Props) {
  const [open, setOpen] = useState(staysOpen)
  const [choices] = useState(() => partChoices(right))
  function toggle() {
    staysOpen = !open
    setOpen(!open)
  }
  return (
    <div className="grid gap-2">
      <Button tone="plain" className="w-fit" aria-expanded={open} onClick={toggle}>
        {t(open ? 'close' : 'open')}
      </Button>
      {open && (
        <ul aria-label={t('list')} className="grid gap-2">
          {choices.map((id) => (
            <li key={id}>
              <Button
                tone="plain"
                className="w-full !justify-start !px-4 !text-start !text-base !font-normal"
                onClick={() => onChoose(id)}
              >
                {vocabularyByPart.get(id)?.meaningEn}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
