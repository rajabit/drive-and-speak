import type { LimitsConfig } from './config'
import { createCounter } from './counters'

export { configFromEnv, type LimitsConfig } from './config'

export type Limits = ReturnType<typeof createLimits>

/** What holds for everyone together. What one learner may use is up to the LinguaCulture app. */
export function createLimits(config: LimitsConfig, now: () => number = Date.now) {
  const counter = createCounter(config.file, now)
  const running = { total: 0, learners: new Map<number, number>() }

  return {
    /** Whether today's share for everyone together is used up. */
    isFull: () => counter.current().total >= config.totalDaily,

    /**
     * Counts one recording, whatever becomes of it: one that cannot be read still takes a place
     * and work. Call right before scoring, with no `await` between `isFull` and this, so
     * parallel requests cannot both take the last one.
     */
    count() {
      counter.current().total += 1
      counter.save()
    },

    /**
     * Takes a place among the requests in progress; returns how to give it back, or null.
     * `learner` is null when nobody signs in, because the scores are made up.
     */
    enter(learner: number | null): (() => void) | null {
      const { learners } = running
      // Nobody may fill every place, and one learner never needs more than two.
      const own = learner === null ? 0 : (learners.get(learner) ?? 0)
      if (running.total >= config.maxConcurrent || own >= 2) return null
      running.total += 1
      if (learner !== null) add(learners, learner, 1)
      return () => {
        running.total -= 1
        if (learner !== null) add(learners, learner, -1)
      }
    },
  }
}

/** Entries at zero go, so the map holds only what is running. */
function add(map: Map<number, number>, key: number, change: number) {
  const next = (map.get(key) ?? 0) + change
  if (next > 0) map.set(key, next)
  else map.delete(key)
}
