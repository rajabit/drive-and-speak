import type { NewLearningEvent } from '@ds/contracts'
import { beforeEach, expect, it, vi } from 'vitest'

const stored = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (key: string) => stored.get(key),
  update: async (key: string, change: (old: unknown) => unknown) => {
    stored.set(key, change(stored.get(key)))
  },
}))

/** Each open tab has its own copy of the code. */
async function openTab() {
  vi.resetModules()
  const { useProgress } = await import('./store')
  await vi.waitFor(() => expect(useProgress.getState().loaded).toBe(true))
  return useProgress.getState()
}
const heard = (itemId: string): NewLearningEvent => ({
  source: 'quiz',
  type: 'listened',
  itemId,
  correct: true,
  attempt: 1,
})
const items = (events: unknown) => (events as { itemId: string }[]).map(({ itemId }) => itemId)

beforeEach(() => stored.clear())

it('keeps what two open tabs record', async () => {
  const [one, two] = [await openTab(), await openTab()]
  one.record(heard('horn'))
  two.record(heard('roof'))
  one.record(heard('door'))
  expect(items((await openTab()).events)).toEqual(['horn', 'roof', 'door'])
})
