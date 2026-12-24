import type { LearningEvent, NewLearningEvent } from '@ds/contracts'
import { get, set } from 'idb-keyval'
import { create } from 'zustand'

const KEY = 'ds-events'

type Progress = {
  events: LearningEvent[]
  loaded: boolean
  record(event: NewLearningEvent): void
  clear(): void
}

function save(events: LearningEvent[]) {
  // Storage can be blocked, for example in a private window. Progress then lasts for this visit.
  set(KEY, events).catch(() => {})
}

/** Everything the learner did, kept on this device only. */
export const useProgress = create<Progress>((setState, getState) => ({
  events: [],
  loaded: false,
  record(event) {
    const events = [...getState().events, { ...event, at: Date.now() } as LearningEvent]
    setState({ events })
    if (getState().loaded) save(events)
  },
  clear() {
    setState({ events: [] })
    save([])
  },
}))

get<LearningEvent[]>(KEY)
  .catch(() => undefined)
  .then((stored) => {
    const events = [...(stored ?? []), ...useProgress.getState().events]
    useProgress.setState({ events, loaded: true })
    save(events)
  })
