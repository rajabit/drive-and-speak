import { safetyQuestions, scenes, vocabularyByPart } from '@ds/content'
import { partSpec } from '@ds/contracts'
import { expect, it } from 'vitest'
import { partChoices } from './PartChoice'

it('offers one right part for everything the driving test asks to use', () => {
  const asked = [
    ...scenes.flatMap(({ nodes }) =>
      Object.values(nodes).flatMap((node) => (node.type === 'tap-part' ? [node.partIds] : [])),
    ),
    ...safetyQuestions.filter(({ kind }) => kind === 'show-me').map(({ partIds }) => partIds),
  ]
  expect(asked.length).toBeGreaterThan(7)
  for (const right of asked) {
    const choices = partChoices(right)
    expect(new Set(choices).size).toBe(4)
    expect(choices.filter((id) => right.includes(id))).toHaveLength(1)
    for (const id of choices) {
      expect(partSpec(id).zone).toBe(partSpec(right[0] ?? id).zone)
      expect(vocabularyByPart.get(id)?.meaningEn).toBeTruthy()
    }
  }
})
