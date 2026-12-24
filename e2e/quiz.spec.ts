import type { PartId, Quiz } from '@ds/contracts'
import type { Page } from '@playwright/test'
import { button, carArrived, expect, finishRecording, test } from './support/app'
import { line, quizzes, vocabularyByPart } from './support/content'
import { spotOf, spotsOf, tapAt, viewSettled } from './support/three'

test.use({ consent: true })

const wordOf = (id: string) => vocabularyByPart.get(id as PartId)?.word ?? id

/** Works out which question is on screen from what the learner can read. */
async function current(page: Page): Promise<Quiz> {
  const heading = await page.getByRole('heading', { level: 2 }).textContent()
  // A spoken order hides its words until they are asked for.
  if (heading === 'Listen, then do it on the car.') await button(page, 'Show the words').click()
  const text = (await page.locator('main').textContent()) ?? ''
  const found = async () => {
    if (heading === 'What is the highlighted part called?') {
      const names = await page.locator('ul li button').allTextContents()
      return quizzes.find(
        (q) =>
          q.type === 'name-part' &&
          [q.partId, ...q.distractorPartIds].map(wordOf).sort().join() === names.sort().join(),
      )
    }
    if (heading === 'Fill the gap.')
      return quizzes.find(
        (q) => q.type === 'fill-gap' && text.includes(q.before) && text.includes(q.after),
      )
    const type =
      heading === 'Tap this part on the car.'
        ? 'find-part'
        : heading === 'Listen, then do it on the car.'
          ? 'command'
          : 'pronounce'
    return quizzes.find((q) => q.type === type && text.includes(line(q.lineId).text))
  }
  const quiz = await found()
  if (!quiz) throw new Error(`Unknown question: ${heading}`)
  return quiz
}

/**
 * Taps the right part. When it is out of sight, a wrong tap first: the app then
 * turns the car to the answer. Returns whether it was right first time.
 */
async function tapAnswer(page: Page, part: PartId) {
  const right = page.getByText('That’s right.').or(page.getByText("That's right."))
  const wrong = page.getByText('Not that one.')
  await carArrived(page)
  await viewSettled(page)
  let first = true
  const spot = await spotOf(page, part)
  if (spot) await tapAt(page, spot)
  if (await right.isVisible()) return first
  if (!(await wrong.isVisible())) {
    const box = await page.locator('canvas').boundingBox()
    if (!box) throw new Error('No car')
    // Spread over the car until one lands on any other part.
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.35, 0.55],
      [0.65, 0.55],
      [0.5, 0.7],
      [0.25, 0.4],
    ]) {
      await tapAt(page, {
        x: box.x + box.width * (fx as number),
        y: box.y + box.height * (fy as number),
      })
      if ((await wrong.isVisible()) || (await right.isVisible())) break
    }
  }
  if (await right.isVisible()) return false
  await expect(wrong).toBeVisible()
  first = false
  await viewSettled(page)
  // The app may give a tap to a small part nearby, so try another place on the part.
  let attempt = 0
  await expect
    .poll(async () => {
      const spots = await spotsOf(page, part)
      const spot = spots[attempt++ % Math.max(1, spots.length)]
      if (spot) await tapAt(page, spot)
      return right.isVisible()
    })
    .toBe(true)
  return first
}

test('a whole round with one wrong answer ends at the summary @wide', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/quiz')
  let answeredWrong = false
  let notFirstTime = 0

  for (let number = 1; number <= 10; number++) {
    await expect(page.getByText(`${number} of 10`)).toBeVisible()
    const quiz = await current(page)
    // Cannot be tapped where the app leaves it (see known-bugs.spec.ts): skip it.
    if (quiz.partId === 'exhaust-pipe' && quiz.type === 'find-part') {
      notFirstTime++
      await button(page, 'Skip this question').click()
      continue
    }
    let first = true
    if (quiz.type === 'find-part' || quiz.type === 'command') {
      first = await tapAnswer(page, quiz.partId)
    } else if (quiz.type === 'pronounce') {
      await button(page, 'Speak').click()
      await finishRecording(page)
      await expect(page.getByText(/^Score \d+$/)).toBeVisible()
      first = !(await page.getByText('Listen once more').isVisible())
    } else {
      const answer = quiz.type === 'fill-gap' ? quiz.answer : wordOf(quiz.partId)
      if (!answeredWrong) {
        answeredWrong = true
        first = false
        const other =
          quiz.type === 'fill-gap'
            ? (quiz.distractors[0] as string)
            : wordOf(quiz.distractorPartIds[0] as string)
        await button(page, other).click()
        await expect(page.getByText('Not that one.')).toBeVisible()
        await expect(page.getByRole('button', { name: new RegExp(`^${other}`) })).toBeDisabled()
      }
      await page.getByRole('button', { name: new RegExp(`^${answer}`) }).click()
      await expect(page.getByText("That's right.")).toBeVisible()
    }
    if (!first) notFirstTime++
    await button(page, number === 10 ? 'See the result' : 'Next question').click()
  }

  expect(answeredWrong).toBe(true)
  const summary = page.getByRole('main')
  await expect(summary).toContainText(`${10 - notFirstTime} out of 10`)
  await expect(page.getByRole('heading', { name: 'Look at these words again' })).toBeVisible()
  await expect(button(page, 'Another round')).toBeVisible()
  await page.getByRole('link', { name: 'See your report' }).click()
  await expect(page).toHaveURL('/report')
  await expect(page.getByRole('heading', { name: 'Your practice so far' })).toBeVisible()
})
