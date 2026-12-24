import { addressKey } from './address'
import type { LimitsConfig } from './config'
import { createCounters, MAX_ADDRESSES } from './counters'
import { createToken, newVisitorId, readToken } from './token'

export { clientAddress } from './address'
export { configFromEnv, type LimitsConfig } from './config'
export { TOKEN_LIFETIME_MS } from './token'

export type Limits = ReturnType<typeof createLimits>

export function createLimits(config: LimitsConfig, now: () => number = Date.now) {
  const counters = createCounters(config.file, now)
  const running = new Map<string, number>()
  let runningTotal = 0

  /** Scored recordings this visitor can still make today. */
  function remaining(visitor: string) {
    const { total, visitors } = counters.current()
    const own = config.visitorDaily - (visitors.get(visitor) ?? 0)
    return Math.max(0, Math.min(own, config.totalDaily - total))
  }

  /** A token for this visitor. Renewing one costs nothing and keeps their count. */
  const issue = (visitor: string) => ({
    token: createToken(config.secret, visitor, now()),
    remaining: remaining(visitor),
  })

  return {
    config,
    remaining,
    renew: issue,

    visitorOf: (token: string) => readToken(config.secret, token, now()),

    /** A new visitor, or null when this address has had its share for today. */
    open(address: string) {
      const { addresses } = counters.current()
      const key = addressKey(config.secret, address)
      const used = addresses.get(key) ?? 0
      if (used >= config.sessionsPerAddressDaily) return null
      if (used === 0 && addresses.size >= MAX_ADDRESSES) return null
      addresses.set(key, used + 1)
      counters.save()
      return issue(newVisitorId())
    },

    /** Why this visitor cannot be scored now, or null. */
    refusal(visitor: string): 'visitor-limit' | 'daily-budget' | null {
      const { total, visitors } = counters.current()
      if (total >= config.totalDaily) return 'daily-budget'
      if ((visitors.get(visitor) ?? 0) >= config.visitorDaily) return 'visitor-limit'
      return null
    },

    /**
     * Counts one scoring. Call right before the provider, with no `await` between
     * `refusal` and this, so parallel requests cannot both take the last one.
     */
    count(visitor: string) {
      const state = counters.current()
      state.total += 1
      state.visitors.set(visitor, (state.visitors.get(visitor) ?? 0) + 1)
      counters.save()
    },

    /** Gives a counted scoring back: only for one that never reached a paid service. */
    uncount(visitor: string) {
      const state = counters.current()
      const used = state.visitors.get(visitor)
      // Gone when midnight passed in between: there is nothing to give back.
      if (!used) return
      state.total -= 1
      state.visitors.set(visitor, used - 1)
      counters.save()
    },

    /** Takes a place among the requests in progress; returns how to give it back, or null. */
    enter(visitor: string): (() => void) | null {
      const own = running.get(visitor) ?? 0
      // One visitor never needs more than two, and must not be able to fill every place.
      if (runningTotal >= config.maxConcurrent || own >= 2) return null
      runningTotal += 1
      running.set(visitor, own + 1)
      return () => {
        runningTotal -= 1
        const left = (running.get(visitor) ?? 1) - 1
        if (left > 0) running.set(visitor, left)
        else running.delete(visitor)
      }
    },
  }
}
