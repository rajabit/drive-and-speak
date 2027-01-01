import type { Page } from '@playwright/test'
import { button, expect, finishRecording, openExplorer, test } from './support/app'

// The test API gives made-up scores, which need no account, so the replies about accounts are made up here.

const period = (percent: number) => ({ percent, resetsAt: '2030-03-04T14:00:00Z' })
const signedOut = { needsSignIn: true, account: null, usage: null }
const signedIn = {
  needsSignIn: false,
  account: { name: 'Sam Lee' },
  usage: { enforced: true, unlimited: false, weekly: period(40), monthly: period(12.4) },
}

const session = (page: Page, body: unknown) =>
  page.route('**/api/session', (route) => route.fulfill({ json: body }))
const signInLink = (page: Page) =>
  page.getByRole('link', { name: 'Sign in to have your speaking scored' })

test.describe('with made-up scores', () => {
  test('nothing is said about accounts @wide', async ({ page }) => {
    const asked = page.waitForResponse('**/api/session')
    await page.goto('/')
    await asked
    await expect(page.getByRole('heading', { name: 'Driving test' })).toBeVisible()
    await expect(page.getByText(/sign|account|allowance/i)).toHaveCount(0)
  })
})

test.describe('signed out', () => {
  test.use({ consent: true })
  test.beforeEach(({ page }) => session(page, signedOut))

  test('signing in is offered before recording, and comes back to the same part', async ({
    page,
  }) => {
    await openExplorer(page, '/explore?part=horn')
    await expect(signInLink(page)).toHaveAttribute(
      'href',
      `/api/auth/start?return=${encodeURIComponent('/explore?part=horn')}`,
    )
    await expect(button(page, 'Speak')).toHaveCount(0)
    await expect(button(page, 'Hear the word')).toBeVisible()
  })

  test('the place in the test is kept across signing in @wide', async ({ page }) => {
    // Stands in for the website: straight back to where the learner was.
    await page.route('**/api/auth/start**', (route) => {
      const back = new URL(route.request().url()).searchParams.get('return') as string
      return route.fulfill({ status: 302, headers: { location: back } })
    })
    await page.goto('/drive?mode=test')
    await button(page, 'Take the test').click()
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Your place is saved.')).toBeVisible()
    await signInLink(page).press('Enter')
    await button(page, 'Carry on: Scene 1 of 10').click()
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 })
  })

  test('the test can go on without an account', async ({ page }) => {
    const sent: string[] = []
    page.on('request', (r) => r.url().includes('/api/speech/') && sent.push(r.url()))
    await page.goto('/drive?mode=test')
    await button(page, 'Take the test').click()
    await expect(signInLink(page)).toBeVisible({ timeout: 30_000 })
    await button(page, 'Continue without speaking').click()
    await expect(signInLink(page)).toBeHidden()
    expect(sent).toEqual([])
  })

  test('a failed sign-in is explained once and leaves no history @wide', async ({ page }) => {
    await page.goto('/quiz')
    await page.goto('/?sign-in=failed')
    await expect(page.getByRole('alert')).toContainText('Signing in did not work.')
    await expect(page).toHaveURL(/\/$/)
    await button(page, 'Close').press('Enter')
    await expect(page.getByRole('alert')).toBeHidden()
    await page.goBack()
    await expect(page).toHaveURL(/\/quiz$/)
  })
})

test.describe('signed in', () => {
  test.use({ consent: true })

  test('the home screen shows the allowance and signs out @wide', async ({ page }) => {
    await session(page, signedIn)
    await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 204 }))
    await page.goto('/')
    const account = page.getByRole('region', { name: 'Your account' })
    await expect(account).toContainText('Signed in as Sam Lee')
    await expect(account).toContainText('This week40% used')
    await expect(account).toContainText('This month12% used')
    await button(page, 'Sign out').click()
    await expect(account.getByRole('link', { name: 'Sign in' })).toBeFocused()
  })

  test('no bars when nothing is limited', async ({ page }) => {
    await session(page, { ...signedIn, usage: { ...signedIn.usage, unlimited: true } })
    await page.goto('/')
    await expect(page.getByText('Signed in as')).toBeVisible()
    await expect(page.getByText('% used')).toHaveCount(0)
  })

  test('a used-up allowance says when it starts again', async ({ page }) => {
    await session(page, signedIn)
    await page.route('**/api/speech/**', (route) =>
      route.fulfill({
        status: 429,
        json: {
          error: {
            code: 'usage-limit',
            message: '',
            period: 'weekly',
            resetsAt: '2030-03-04T14:00:00Z',
          },
        },
      }),
    )
    await page.goto('/drive?mode=learning')
    await button(page, 'Learn').click()
    await button(page, 'Answer').click({ timeout: 30_000 })
    await finishRecording(page)
    await expect(page.getByText('your weekly AI allowance')).toBeVisible()
    await expect(page.getByText(/It starts again on Monday,? 4 March at \d\d:\d\d\./)).toBeVisible()
    await expect(button(page, 'Answer')).toHaveCount(0)
    await button(page, 'Try again').click()
    await expect(button(page, 'Answer')).toBeFocused()
  })
})
