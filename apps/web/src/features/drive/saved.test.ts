// @vitest-environment happy-dom
import { safetyQuestions, scenes } from '@ds/content'
import { expect, it } from 'vitest'
import { startRun } from './engine/run'
import { savedRun, saveRun } from './saved'

const content = { scenes, questions: safetyQuestions }

it('offers only a saved test that can still be played', () => {
  const run = {
    ...startRun(scenes),
    lineId: 's10-passed',
    clip: { id: 'car-park', waitForEnd: false },
  }
  const offered = (saved: unknown) => {
    saveRun({ mode: 'test', run: saved as typeof run })
    return savedRun(content)?.run ?? null
  }
  expect(offered(run)).toEqual(run)
  expect(offered({ ...run, lineId: 'gone' })).toBeNull()
  expect(offered({ ...run, clip: { id: 'gone', waitForEnd: false } })).toBeNull()
  expect(offered({ from: 'an older version' })).toBeNull()
})
