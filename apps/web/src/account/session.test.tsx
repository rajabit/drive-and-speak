// @vitest-environment happy-dom
import type { SessionResponse, Usage } from '@ds/contracts'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signInHref } from './links'
import { signOut, usedAllowance, useSession, useSessionStore } from './session'

const period = (percent: number) => ({ percent, resetsAt: '2030-03-04T14:00:00Z' })
const usage: Usage = { enforced: true, unlimited: false, weekly: period(40), monthly: period(10) }
const signedIn: SessionResponse = { needsSignIn: false, account: { name: 'Sam' }, usage }

const api = vi.fn<typeof fetch>()
const reply =
  (body: unknown, status = 200) =>
  async () =>
    new Response(body === null ? null : JSON.stringify(body), { status })
const open = () => act(async () => renderHook(useSession))

beforeEach(() => {
  vi.stubGlobal('fetch', api)
  useSessionStore.setState({ session: null, unavailable: false, limit: null, stale: true })
  api.mockImplementation(reply(signedIn))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  api.mockReset()
})

describe('session', () => {
  it('is asked for once, and again after a score was charged', async () => {
    await open()
    await open()
    expect(api).toHaveBeenCalledOnce()
    usedAllowance()
    await open()
    expect(api).toHaveBeenCalledTimes(2)
  })
  it('does not take an unreachable website for being signed out', async () => {
    api.mockImplementation(reply({}, 502))
    await open()
    expect(useSessionStore.getState()).toMatchObject({ session: null, unavailable: true })
  })
  it('knows an allowance is used up before any recording', async () => {
    api.mockImplementation(reply({ ...signedIn, usage: { ...usage, weekly: period(100) } }))
    await open()
    expect(useSessionStore.getState().limit?.period).toBe('weekly')
  })
  it('refuses nobody while limits are not enforced', async () => {
    const full = { ...usage, enforced: false, weekly: period(100) }
    api.mockImplementation(reply({ ...signedIn, usage: full }))
    await open()
    expect(useSessionStore.getState().limit).toBeNull()
  })
  it('is signed out only once the API agrees', async () => {
    await open()
    api.mockImplementation(reply(null, 500))
    expect(await signOut()).toBe(false)
    expect(useSessionStore.getState().session?.account).toBeTruthy()
    api.mockImplementation(reply(null, 204))
    expect(await signOut()).toBe(true)
    expect(useSessionStore.getState().session?.needsSignIn).toBe(true)
  })
})

describe('signInHref', () => {
  it('comes back to the same page, without the note about the last try', () => {
    expect(signInHref('/drive?mode=test&sign-in=failed')).toBe(
      `/api/auth/start?return=${encodeURIComponent('/drive?mode=test')}`,
    )
  })
})
