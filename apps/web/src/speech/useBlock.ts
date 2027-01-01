import { type Limit, useSession } from '../account/session'

/** Why a recording would not be scored, as far as is known before making one. */
export function useBlock(): 'sign-in' | Limit | null {
  const { session, limit } = useSession()
  if (session?.needsSignIn) return 'sign-in'
  return limit && Date.parse(limit.resetsAt) > Date.now() ? limit : null
}
