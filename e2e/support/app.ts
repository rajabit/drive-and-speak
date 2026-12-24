// biome-ignore-all lint/suspicious/noExplicitAny: three.js objects reached from inside the page
import { test as base, expect, type Page } from '@playwright/test'
import { observeThree } from './three'

export { expect }

/** Every test fails on an error the app did not catch. */
export const test = base.extend<{ consent: boolean }>({
  consent: [false, { option: true }],
  page: async ({ page, consent }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(observeThree)
    if (consent) await page.addInitScript(() => localStorage.setItem('ds-speech-consent', 'yes'))
    await use(page)
    expect(errors, 'errors on the page').toEqual([])
  },
})

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })

/** Waits until the meter has heard the fake microphone, then ends the recording. */
export async function finishRecording(page: Page, beforeDone = async () => {}) {
  await expect(button(page, 'Done')).toBeVisible()
  // Ending before any sound would be "nothing heard". Now and then the browser never starts the
  // meter on a busy machine; the app then sends the recording all the same.
  await page
    .locator('.bg-tarmac span.flex-1:not(.opacity-25)')
    .first()
    .waitFor({ state: 'attached', timeout: 5000 })
    .catch(() => {})
  await beforeDone()
  await button(page, 'Done').click()
}

export const car = (page: Page) => page.locator('canvas')

/**
 * Waits until the car is in the 3D scene. The loading note is no use for this: it
 * is also absent before the page has drawn anything.
 */
export async function carArrived(page: Page) {
  await page.waitForFunction(
    () => {
      let found = false
      ;(window as any).__view?.scene.traverse((node: any) => {
        found ||= String(node.userData.name ?? node.name).startsWith('part__')
      })
      return found
    },
    undefined,
    { timeout: 30_000 },
  )
}

export async function openExplorer(page: Page, path = '/explore') {
  await page.goto(path)
  await carArrived(page)
}
