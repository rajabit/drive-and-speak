import { useProgress } from '../../../progress/store'

/**
 * Keeps what the learner did. The contract has no source for this trial, so it goes in as a drive
 * with its own scene id, which keeps it apart from the ten scenes of the test.
 */
export function recordChoice(lineId: string, correct: boolean, heardOnly: boolean) {
  const { record } = useProgress.getState()
  const event = {
    itemId: lineId,
    correct,
    attempt: 1,
    source: 'drive' as const,
    sceneId: 'road',
  }
  record({ type: 'direction-chosen', ...event })
  // With the words on screen, the answer says nothing about their listening.
  if (heardOnly) record({ type: 'listened', ...event })
}
