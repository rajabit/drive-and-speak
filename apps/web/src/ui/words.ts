import { vocabularyByPart } from '@ds/content'
import type { PartId } from '@ds/contracts'

/** The English name of a part. The id stands in while the lesson writer has no word for it. */
export function partWord(id: PartId): string {
  const word = vocabularyByPart.get(id)?.word
  if (word) return word
  const spaced = id.replaceAll('-', ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
