import type { SessionResponse, Usage } from '@ds/contracts'
import { useEffect } from 'react'
import { create } from 'zustand'

/** An allowance there is not enough left of, and when it starts again. */
export type Limit = { period: 'weekly' | 'monthly'; resetsAt: string }

type State = {
  /** Null until the API has answered. Not the same as signed out. */
  session: SessionResponse | null
  /** The website could not say whether the learner is signed in. */
  unavailable: boolean
  /** Kept for this visit only: no recording is offered until it passes or the learner asks. */
  limit: Limit | null
  /** What is here may be out of date, so the next screen that shows it asks again. */
  stale: boolean
}

export const useSessionStore = create<State>(() => ({
  session: null,
  unavailable: false,
  limit: null,
  stale: true,
}))

let asking = false

async function load() {
  if (asking) return
  asking = true
  try {
    const response = await fetch('/api/session')
    const session = response.ok ? ((await response.json()) as SessionResponse) : null
    if (!session) return useSessionStore.setState({ unavailable: response.status === 502 })
    useSessionStore.setState(({ limit }) => ({
      session,
      unavailable: false,
      stale: false,
      limit: session.account ? (spent(session.usage) ?? limit) : null,
    }))
  } catch {
    // Offline: the screens work as before, and a recording will say what is wrong.
  } finally {
    asking = false
  }
}

/** The one copy of the session, asked for when a screen first needs it. */
export function useSession() {
  useEffect(() => {
    if (useSessionStore.getState().stale) void load()
  }, [])
  return useSessionStore()
}

/** Whether people with an account are refused at some point. */
export const isLimited = (usage: Usage | null): usage is Usage =>
  usage?.enforced === true && !usage.unlimited

/** The allowance that is already used up. The monthly one first: it usually lasts longer. */
function spent(usage: Usage | null): Limit | null {
  if (!isLimited(usage)) return null
  for (const period of ['monthly', 'weekly'] as const) {
    const { percent, resetsAt } = usage[period]
    if (percent !== null && percent >= 100 && resetsAt) return { period, resetsAt }
  }
  return null
}

export const signedOut = () =>
  useSessionStore.setState({
    session: { needsSignIn: true, account: null, usage: null },
    limit: null,
    stale: false,
  })

export const reachedLimit = (limit: Limit) => useSessionStore.setState({ limit, stale: true })

export const forgetLimit = () => useSessionStore.setState({ limit: null })

/** A score was charged to the account, if there is one. */
export function usedAllowance() {
  if (useSessionStore.getState().session?.account) useSessionStore.setState({ stale: true })
}

export async function signOut() {
  const response = await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => null)
  if (response?.ok) signedOut()
  return response?.ok === true
}
