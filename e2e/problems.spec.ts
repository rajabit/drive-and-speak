import type { Page } from '@playwright/test'
import { button, expect, finishRecording, openExplorer, test } from './support/app'

/** The explorer with a word card open, ready to record. */
async function atSpeak(page: Page) {
  await openExplorer(page, '/explore?part=horn')
  await expect(button(page, 'Speak')).toBeVisible()
}

const score = (page: Page) => page.getByText(/^Score \d+$/)

test.describe('without consent yet', () => {
  test('refusing consent records nothing and can be changed', async ({ page }) => {
    const sent: string[] = []
    page.on('request', (r) => r.url().includes('/api/speech/') && sent.push(r.url()))
    await atSpeak(page)
    await button(page, 'Speak').click()
    await button(page, 'Not now').click()
    await expect(button(page, 'Speak')).toBeFocused()
    expect(sent).toEqual([])
    await button(page, 'Speak').click()
    await expect(button(page, 'Agree and start recording')).toBeVisible()
  })
})

test.describe('after consent', () => {
  test.use({ consent: true })

  test('refusing the microphone says how to allow it', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    })
    await atSpeak(page)
    await button(page, 'Speak').click()
    await expect(page.getByText('This page may not use your microphone.')).toBeVisible()
    await expect(button(page, 'Speak')).toBeEnabled()
    await expect(button(page, 'Close')).toBeVisible()
  })

  test('offline when the recording is sent, then online again', async ({ page, context }) => {
    await atSpeak(page)
    await button(page, 'Speak').click()
    await finishRecording(page, () => context.setOffline(true))
    await expect(page.getByText("We couldn't reach the server.")).toBeVisible()
    await context.setOffline(false)
    await button(page, 'Speak').click()
    await finishRecording(page)
    await expect(score(page)).toBeVisible()
  })

  // The API's limits have their own tests; here only what the learner is told.
  for (const [code, status, extra, message] of [
    ['sign-in-required', 401, {}, 'Scores need a LinguaCulture account.'],
    [
      'usage-limit',
      429,
      { period: 'monthly', resetsAt: '2030-03-04T14:00:00Z' },
      'Not enough of your monthly AI allowance is left for this.',
    ],
    ['daily-budget', 503, {}, 'Scoring is full for everyone today.'],
  ] as const) {
    test(`reaching the limit (${code}) is explained`, async ({ page }) => {
      await page.route('**/api/speech/**', (route) =>
        route.fulfill({ status, json: { error: { code, message: code, ...extra } } }),
      )
      await atSpeak(page)
      await button(page, 'Speak').click()
      await finishRecording(page)
      await expect(page.getByText(message)).toBeVisible()
      // Only a refusal about this learner takes the record button away.
      await expect(button(page, 'Speak')).toHaveCount(code === 'daily-budget' ? 1 : 0)
    })
  }

  test('a busy service is tried again without the learner doing anything', async ({ page }) => {
    let refused = 0
    await page.route('**/api/speech/**', (route) =>
      refused++ === 0
        ? route.fulfill({ status: 503, json: { error: { code: 'busy', message: 'busy' } } })
        : route.continue(),
    )
    await atSpeak(page)
    await button(page, 'Speak').click()
    await finishRecording(page)
    await expect(score(page)).toBeVisible()
    expect(refused).toBe(2)
  })

  test('the driving test can go on without an account', async ({ page }) => {
    await page.route('**/api/speech/**', (route) =>
      route.fulfill({ status: 401, json: { error: { code: 'sign-in-required', message: '' } } }),
    )
    await page.goto('/drive?mode=test')
    await button(page, 'Take the test').click()
    await button(page, 'Answer').click({ timeout: 30_000 })
    await finishRecording(page)
    await expect(page.getByText('Scores need a LinguaCulture account.')).toBeVisible()
    await button(page, 'Continue without speaking').click()
    await expect(page.getByText('Scores need a LinguaCulture account.')).toBeHidden()
  })

  test('the practice round can go on without a microphone', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('', 'NotFoundError'))
    })
    await page.goto('/quiz')
    while (!(await button(page, 'Speak').isVisible()))
      await button(page, 'Skip this question').click()
    await button(page, 'Speak').click()
    await expect(page.getByText('No microphone is available.')).toBeVisible()
    await expect(button(page, 'Skip this question')).toBeVisible()
  })
})
