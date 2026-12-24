import AxeBuilder from '@axe-core/playwright'
import type { PartId } from '@ds/contracts'
import type { Page } from '@playwright/test'
import { button, carArrived, expect, test } from './support/app'
import { line, quizzes, scenes, vocabularyByPart } from './support/content'
import { savedRun } from './support/drive'

test.use({ consent: true })

const panel = (page: Page) => page.getByRole('group', { name: 'Instructions and answers' })
const meaningOf = (id: PartId) => vocabularyByPart.get(id)?.meaningEn as string

for (const [path, title, ready] of [
  ['/', 'Drive & Speak', 'Drive & Speak'],
  ['/explore?part=horn', 'Get to know the car – Drive & Speak', 'Horn'],
  ['/quiz', 'Practice – Drive & Speak', 'Practice'],
  ['/drive', 'Driving test – Drive & Speak', 'Driving test'],
  ['/report', 'Report – Drive & Speak', 'Report'],
] as const)
  test(`${path} has its own title and no faults a checker can find`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: ready, exact: true })).toBeVisible({
      timeout: 30_000,
    })
    await expect(page).toHaveTitle(title)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([])
  })

test('a part can be found from the list, with the keyboard alone', async ({ page }) => {
  await page.goto('/quiz')
  const heading = page.getByRole('heading', { name: 'Tap this part on the car.' })
  // Which question comes first is chance.
  while (!(await heading.isVisible())) await button(page, 'Skip this question').press('Enter')
  await carArrived(page)
  const text = (await page.locator('main').textContent()) ?? ''
  const quiz = quizzes.find((q) => q.type === 'find-part' && text.includes(line(q.lineId).text))
  await button(page, 'Choose from a list').press('Enter')
  await button(page, meaningOf(quiz?.partId as PartId)).press('Enter')
  await expect(page.getByText("That's right.")).toBeVisible()
  await button(page, 'Next question').press('Enter')
  await expect(page.locator('body')).not.toBeFocused()
})

test('the driving test can be answered without touching the car', async ({ page }) => {
  await page.goto('/drive?mode=learning')
  const scene = scenes.find(({ number }) => number === 10)
  await page.getByRole('button', { name: new RegExp(scene?.title as string) }).press('Enter')
  // The keyboard lands in the panel once the test puts something there to press.
  const list = button(page, 'Choose from a list')
  await expect(list).toBeVisible({ timeout: 40_000 })
  await list.press('Enter')
  await button(page, meaningOf('ignition')).press('Enter')
  await expect(page.getByText('Correct.')).toBeVisible()
  await expect(panel(page)).toBeFocused()
})

test('the keyboard keeps its place when a button goes away', async ({ page }) => {
  await page.goto('/drive?mode=learning')
  await button(page, 'Learn').click()
  await expect(button(page, 'Answer')).toBeVisible({ timeout: 40_000 })
  await button(page, 'Show the answer').press('Enter')
  await expect(button(page, 'Show the answer')).toBeHidden()
  await expect(panel(page)).toBeFocused()
  // The first thing after it is what comes next.
  await expect(button(page, 'Listen again')).toBeVisible()
  await button(page, 'Continue without speaking').press('Enter')
  await expect.poll(async () => (await savedRun(page)).nodeId).not.toBe('reply')
  await expect(page.locator('body')).not.toBeFocused()
})

test('with text at 200% the words of the driving test stay in sight', async ({ page }) => {
  await page.goto('/drive?mode=learning')
  await button(page, 'Learn').click()
  await expect(button(page, 'Answer')).toBeVisible({ timeout: 40_000 })
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  const words = page.getByText(line('s01-are-you-here').text)
  await words.scrollIntoViewIfNeeded()
  await expect(words).toBeInViewport({ ratio: 0.5 })
  await button(page, 'Continue without speaking').scrollIntoViewIfNeeded()
  await expect(button(page, 'Continue without speaking')).toBeInViewport({ ratio: 0.99 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
