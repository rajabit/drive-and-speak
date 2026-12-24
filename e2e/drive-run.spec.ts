import { button, expect, test } from './support/app'
import { playTest } from './support/drive'

test.use({ consent: true })

test('ten scenes in Test mode end at a report', async ({ page }) => {
  // Every line is heard in full and every road picture watched.
  test.setTimeout(420_000)
  await page.goto('/drive?mode=test')
  await button(page, 'Take the test').click()

  expect(await playTest(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

  await expect(page).toHaveURL('/report')
  await expect(page.getByRole('heading', { name: 'You passed' })).toBeVisible()
  await expect(page.getByText('Your latest driving test, in Test mode')).toBeVisible()
  await expect(page.getByRole('img', { name: 'L-plate taken off' })).toBeVisible()
  // Every answer was right, and the made-up scores are 80 for clarity.
  const skill = (name: string) => page.getByRole('listitem').filter({ hasText: name })
  await expect(skill('Vocabulary')).toContainText('100%')
  await expect(skill('Pronunciation')).toContainText('80%')
  await expect(skill('Understanding instructions')).toContainText(/9\d%|100%/)
})
