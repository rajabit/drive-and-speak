import { vocabularyByPart } from '@ds/content'
import type { PartId } from '@ds/contracts'

/** English name of a part. Until its lesson is written, the name comes from the id. */
export function partName(id: PartId): string {
  const name = vocabularyByPart.get(id)?.word ?? id.replaceAll('-', ' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}
