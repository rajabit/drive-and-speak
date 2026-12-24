import { addressKey } from './address'
import type { LimitsConfig } from './config'
import { createCounters } from './counters'
import { createToken, newVisitorId, readToken } from './token'

export { clientAddress } from './address'
export { configFromEnv, type LimitsConfig } from './config'
export { TOKEN_LIFETIME_MS } from './token'

export type Limits = ReturnType<typeof createLimits>

/** Who is asking: one browser, and the network address it comes from. */
export type Caller = { visitor: string; address: string }

export function createLimits(config: LimitsConfig, now: () => number = Date.now) {
  const counters = createCounters(config.file, now)
  const running = {
    total: 0,
    visitors: new Map<string, number>(),
    addresses: new Map<string, number>(),
  }
  const keyOf = (address: string) => addressKey(config.secret, address)

  /** Scored recordings left today for this visitor, for their address and for everyone together. */
  function left({ visitor, address }: Caller) {
    const { total, visitors, addresses } = counters.current()
    return {
      visitor: config.visitorDaily - (visitors.get(visitor) ?? 0),
      address: config.addressDaily - (addresses.get(keyOf(address)) ?? 0),
      total: config.totalDaily - total,
    }
  }
  const remaining = (caller: Caller) => Math.max(0, Math.min(...Object.values(left(caller))))

  return {
    config,
    remaining,

    visitorOf: (token: string) => readToken(config.secret, token, now()),

    /** A token for a returning visitor, who keeps their count, or for a new one. */
    open(address: string, visitor: string | null) {
      const caller = { visitor: visitor ?? newVisitorId(), address }
      return {
        token: createToken(config.secret, caller.visitor, now()),
        remaining: remaining(caller),
      }
    },

    /** Why this caller cannot be scored now, or null. */
    refusal(caller: Caller): 'visitor-limit' | 'address-limit' | 'daily-budget' | null {
      const { visitor, address, total } = left(caller)
      if (total <= 0) return 'daily-budget'
      if (visitor <= 0) return 'visitor-limit'
      return address <= 0 ? 'address-limit' : null
    },

    /**
     * Counts one recording, whatever becomes of it: one that cannot be read still takes a place
     * and work. Call right before scoring, with no `await` between `refusal` and this, so
     * parallel requests cannot both take the last one.
     */
    count({ visitor, address }: Caller) {
      const state = counters.current()
      const key = keyOf(address)
      state.total += 1
      state.visitors.set(visitor, (state.visitors.get(visitor) ?? 0) + 1)
      state.addresses.set(key, (state.addresses.get(key) ?? 0) + 1)
      counters.save()
    },

    /** Takes a place among the requests in progress; returns how to give it back, or null. */
    enter({ visitor, address }: Caller): (() => void) | null {
      const key = keyOf(address)
      const { visitors, addresses } = running
      // Nobody may fill every place: one visitor never needs more than two, and an address,
      // where a class can sit together, gets half.
      if (
        running.total >= config.maxConcurrent ||
        (visitors.get(visitor) ?? 0) >= 2 ||
        (addresses.get(key) ?? 0) >= Math.ceil(config.maxConcurrent / 2)
      )
        return null
      running.total += 1
      add(visitors, visitor, 1)
      add(addresses, key, 1)
      return () => {
        running.total -= 1
        add(visitors, visitor, -1)
        add(addresses, key, -1)
      }
    },
  }
}

/** Entries at zero go, so the map holds only what is running. */
function add(map: Map<string, number>, key: string, change: number) {
  const next = (map.get(key) ?? 0) + change
  if (next > 0) map.set(key, next)
  else map.delete(key)
}
