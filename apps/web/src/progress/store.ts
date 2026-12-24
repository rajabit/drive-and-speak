import type { LearningEvent, NewLearningEvent } from '@ds/contracts'
import { get, update } from 'idb-keyval'
import { create } from 'zustand'

const KEY = 'ds-events'

type Progress = {
  events: LearningEvent[]
  /** What was stored on this device has been added, or turned out to be out of reach. */
  loaded: boolean
  record(event: NewLearningEvent): void
}

/** Everything the learner did, kept on this device only. */
export const useProgress = create<Progress>((setState, getState) => ({
  events: [],
  loaded: false,
  record(event) {
    const next = { ...event, at: Date.now() } as LearningEvent
    setState({ events: [...getState().events, next] })
    // Added to what is stored by now, because another tab may have saved something too.
    update<LearningEvent[]>(KEY, (stored = []) => [...stored, next]).catch(() => {
      // Storage can be blocked, for example in a private window. Progress then lasts for this visit.
    })
  },
}))

// Asked for before anything can be recorded, so nothing in here is also in the list already.
get<LearningEvent[]>(KEY)
  .catch(() => undefined)
  .then((stored = []) =>
    useProgress.setState(({ events }) => ({ events: [...stored, ...events], loaded: true })),
  )
