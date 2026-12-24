import type { LearningEvent } from '@ds/contracts'
import type { Page } from '@playwright/test'
import { button, expect, test } from './support/app'

const run = { id: 'seeded', mode: 'test' as const }
const inTest = { at: 1, source: 'drive' as const, sceneId: 'roundabouts', test: run }

/**
 * Listening 100 and 0 = 50. Vocabulary: right second time = 65. Pronunciation
 * (clarity) 60. Instructions: 100 and meaning 90 = 95. Average 68: not passed.
 */
const events: LearningEvent[] = [
  { ...inTest, type: 'listened', itemId: 's06-follow-signs', correct: true, attempt: 1 },
  { ...inTest, type: 'listened', itemId: 's09-how-far', correct: false, attempt: 1 },
  {
    ...inTest,
    type: 'part-chosen',
    expected: ['horn'],
    chosen: 'horn',
    correct: true,
    attempt: 2,
  },
  { ...inTest, type: 'direction-chosen', itemId: 's05-follow-road', correct: true, attempt: 1 },
  { ...inTest, type: 'answered', promptId: 'tell-me-1-a', meaning: 90, clarity: 60 },
  { ...inTest, type: 'test-finished' },
]

async function seed(page: Page, saved: LearningEvent[]) {
  await page.goto('/report')
  await expect(page.getByRole('heading', { name: 'Nothing to report yet' })).toBeVisible()
  await page.evaluate(
    (saved) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('keyval-store')
        open.onupgradeneeded = () => open.result.createObjectStore('keyval')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const write = open.result.transaction('keyval', 'readwrite')
          write.objectStore('keyval').put(saved, 'ds-events')
          write.oncomplete = () => resolve()
        }
      }),
    saved,
  )
  await page.reload()
}

const skill = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name })

async function expectTestResult(page: Page) {
  await expect(page.getByRole('heading', { name: 'Not passed yet' })).toBeVisible()
  await expect(page.getByText('Average: 68%')).toBeVisible()
  await expect(skill(page, 'Listening')).toContainText('50%')
  await expect(skill(page, 'Vocabulary')).toContainText('65%')
  await expect(skill(page, 'Pronunciation')).toContainText('60%')
  await expect(skill(page, 'Understanding instructions')).toContainText('95%')
}

test('the totals are right, and practice does not change the test result @wide', async ({
  page,
}) => {
  await seed(page, events)
  await expectTestResult(page)

  // Practice through the app itself: one question skipped, one answered.
  await page.getByRole('link', { name: 'Practise' }).click()
  const answered = async () => {
    // Skip until a question with written choices comes up.
    while ((await page.locator('main ul li button').count()) === 0)
      await button(page, 'Skip this question').click()
    await page.locator('main ul li button').first().click()
  }
  await answered()
  await page.getByRole('link', { name: 'Home' }).click()
  await page.getByRole('link', { name: 'See your report' }).click()
  await expectTestResult(page)
})

test('a test left before the result is neither passed nor failed', async ({ page }) => {
  await seed(
    page,
    events.filter((event) => event.type !== 'test-finished'),
  )
  await expect(page.getByRole('heading', { name: 'Your practice so far' })).toBeVisible()
})

test('practice alone is neither passed nor failed', async ({ page }) => {
  await seed(page, [
    { at: 1, source: 'quiz', type: 'word-answered', partId: 'boot', correct: false, attempt: 1 },
    { at: 2, source: 'quiz', type: 'word-answered', partId: 'horn', correct: true, attempt: 1 },
  ])
  await expect(page.getByRole('heading', { name: 'Your practice so far' })).toBeVisible()
  await expect(page.getByText('Average: 50%')).toBeVisible()
  await expect(skill(page, 'Listening')).toContainText('Not measured yet')
  await expect(page.getByRole('link', { name: 'See it on the car' })).toHaveAttribute(
    'href',
    '/explore?part=boot',
  )
})
