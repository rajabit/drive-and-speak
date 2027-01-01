import { createContext } from 'react'

/** What the screen around a recording button knows about leaving it to sign in. */
export const SignInNote = createContext<{
  /** What will or will not be kept. */
  note?: string
  /** The address that brings the learner back to this exercise, when the current one does not. */
  returnTo?: string
}>({})
