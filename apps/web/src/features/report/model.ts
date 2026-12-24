import { lines, prompts, quizzes, vocabulary, vocabularyByPart } from '@ds/content'
import type { PartId, Report, SkillId } from '@ds/contracts'
import { PASS_MARK } from '@ds/scoring'

export type Revision =
  | { kind: 'word'; partId: PartId }
  /** A sentence or question that belongs to no single part. */
  | { kind: 'sentence'; id: string; text: string; fa: string; lineId?: string }

function partOfItem(itemId: string): PartId | undefined {
  const word = vocabulary.find((v) =>
    [v.wordLineId, v.commandLineId, ...v.sentenceLineIds].includes(itemId),
  )
  return word?.partId ?? quizzes.find((q) => 'lineId' in q && q.lineId === itemId)?.partId
}

/** Turns the report's ids into things the learner can read and hear, each once. */
export function revisions(revise: Report['revise']): Revision[] {
  const parts = new Set<PartId>(revise.partIds)
  const sentences: Revision[] = []
  for (const itemId of revise.itemIds) {
    const partId = partOfItem(itemId)
    if (partId) {
      parts.add(partId)
      continue
    }
    const line = lines.get(itemId)
    const prompt = prompts.get(itemId)
    if (line)
      sentences.push({ kind: 'sentence', id: itemId, text: line.text, fa: line.fa, lineId: itemId })
    else if (prompt)
      sentences.push({
        kind: 'sentence',
        id: itemId,
        text: prompt.modelAnswer,
        fa: prompt.modelAnswerFa,
      })
  }
  return [...[...parts].map((partId) => ({ kind: 'word' as const, partId })), ...sentences]
}

export const hasWord = (partId: PartId) => vocabularyByPart.has(partId)

export const SKILLS: SkillId[] = ['listening', 'vocabulary', 'pronunciation', 'instructions']

/** Which skill to praise and which to work on, from those that were measured. */
export function strongestAndWeakest(skills: Report['skills']) {
  const measured = SKILLS.filter((id) => skills[id] !== null).sort(
    (a, b) => (skills[b] as number) - (skills[a] as number),
  )
  const best = measured[0]
  const worst = measured.at(-1)
  return {
    strong: best && (skills[best] as number) >= PASS_MARK ? best : null,
    weak: worst && worst !== best ? worst : null,
  }
}
