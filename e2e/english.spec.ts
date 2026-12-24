import type { Page } from '@playwright/test'
import { button, expect, openExplorer, test } from './support/app'

const PERSIAN = /[؀-ۿ]/

/** Widths from the smallest phone in use to a laptop. */
const WIDTHS = [320, 375, 1280]

async function check(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB')
  // Attributes and hidden text too: screen readers say those.
  const html = await page.evaluate(() => document.title + document.documentElement.outerHTML)
  expect(html.match(PERSIAN)?.[0], 'Persian letters').toBeUndefined()
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const spill = document.documentElement.scrollWidth - window.innerWidth
            // Boxes that scroll up and down must not scroll sideways either.
            const boxes = [...document.querySelectorAll('main *, dialog[open] *')].filter(
              (e) =>
                /auto|scroll/.test(getComputedStyle(e).overflowY) &&
                e.scrollWidth > e.clientWidth + 1,
            )
            return Math.max(0, spill) + boxes.length
          }),
        { message: `sideways scroll at ${width}px` },
      )
      .toBe(0)
  }
}

const SCREENS: [string, (page: Page) => Promise<unknown>][] = [
  ['home', (page) => page.goto('/')],
  ['explorer', (page) => openExplorer(page)],
  ['word card', (page) => openExplorer(page, '/explore?part=coolant-reservoir')],
  [
    'list of parts',
    async (page) => {
      await openExplorer(page)
      await button(page, 'List of parts').click()
    },
  ],
  [
    'practice',
    async (page) => {
      await page.goto('/quiz')
      await expect(page.getByText('1 of 10')).toBeVisible()
    },
  ],
  ['test start', (page) => page.goto('/drive')],
  [
    'test running',
    async (page) => {
      await page.goto('/drive?mode=learning')
      await button(page, 'Learn').click()
      await expect(button(page, 'Show the answer')).toBeVisible({ timeout: 30_000 })
      await button(page, 'Show the answer').click()
    },
  ],
  [
    'report',
    async (page) => {
      await page.goto('/report')
      await expect(page.getByRole('heading', { name: 'Nothing to report yet' })).toBeVisible()
    },
  ],
]

for (const [name, open] of SCREENS)
  test(`${name}: English only and nothing sideways`, async ({ page }) => {
    await open(page)
    await check(page)
  })
