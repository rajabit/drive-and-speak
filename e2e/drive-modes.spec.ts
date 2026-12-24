import type { Page } from '@playwright/test'
import { button, expect, finishRecording, test } from './support/app'
import { line, scenes } from './support/content'
import { playTest, savedRun } from './support/drive'

test.use({ consent: true })

const greeting = line('s01-are-you-here').text

const inScene = (page: Page, number: number) =>
  expect(page.getByText(`Scene ${number} of 10`, { exact: true })).toBeVisible()

test('Learning mode has subtitles, replay and the answer @wide', async ({ page }) => {
  // Counted at the player: a line heard before may come from the cache, with no request.
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      document.body.dataset.played = `${document.body.dataset.played ?? ''} ${this.src}`
      return play.call(this)
    }
  })
  const timesPlayed = async () =>
    ((await page.locator('body').getAttribute('data-played')) ?? '').split('s01-are-you-here.mp3')
      .length - 1

  await page.goto('/drive?mode=learning')
  await button(page, 'Learn').click()
  await inScene(page, 1)
  await expect(page.getByRole('img', { name: 'L-plate: Learning mode' })).toBeVisible()
  await expect(page.getByText(greeting)).toBeVisible({ timeout: 30_000 })
  await expect(button(page, 'Listen again')).toBeVisible()
  await expect(button(page, 'Answer')).toBeVisible()

  const before = await timesPlayed()
  await button(page, 'Listen again').click()
  await expect.poll(timesPlayed).toBeGreaterThan(before)
  await button(page, 'Show the answer').click()
  await expect(page.getByText(/Yes, I am/)).toBeVisible()
  await expect(button(page, 'Show the answer')).toBeHidden()
})

test('Test mode gives no help @wide', async ({ page }) => {
  await page.goto('/drive?mode=test')
  await button(page, 'Take the test').click()
  await inScene(page, 1)
  await expect(button(page, 'Answer')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(greeting)).toBeHidden()
  await expect(button(page, 'Listen again')).toBeHidden()
  await expect(button(page, 'Show the answer')).toBeHidden()
  await expect(page.getByRole('img', { name: /L-plate/ })).toHaveCount(0)

  await button(page, 'Answer').click()
  await finishRecording(page)
  await expect(page.getByText('Your answer was received.')).toBeVisible()
  await expect(page.getByText('Model answer')).toBeHidden()
})

test('a wrong roundabout exit says Incorrect and asks again', async ({ page }) => {
  await page.goto('/drive?mode=learning')
  const roundabouts = scenes.find((scene) => scene.number === 6)
  await page.getByRole('button', { name: new RegExp(roundabouts?.title as string) }).click()

  const exit = (n: number) => page.getByRole('button', { name: new RegExp(`Exit ${n}$`) })
  await expect(exit(1)).toBeEnabled({ timeout: 30_000 })
  await exit(1).click()
  await expect(page.getByText(line('s06-incorrect').text, { exact: false })).toBeVisible()
  expect(line('s06-incorrect').text).toContain('Incorrect')
  // The wrong one is marked, and the choice is open again.
  await expect(exit(1)).toContainText('✗')
  await expect(exit(2)).toBeEnabled({ timeout: 30_000 })
  await exit(2).click()
  await expect(page.getByText('Correct.', { exact: false }).last()).toBeVisible()
})

test('a test left halfway carries on where it was @wide', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/drive?mode=test')
  await button(page, 'Take the test').click()
  await playTest(page, (scene) => scene === 2)
  const before = await savedRun(page)

  await button(page, 'Leave').click()
  await page.reload()
  await button(page, 'Carry on: Scene 2 of 10').click()
  await inScene(page, 2)
  await expect(button(page, 'Answer')).toBeVisible({ timeout: 30_000 })
  const after = await savedRun(page)
  expect(after.test).toEqual(before.test)
  expect(after.events).toEqual(before.events)
})
