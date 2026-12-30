import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, test } from './support/app'
import { line } from './support/content'
import { observeThree } from './support/three'

/** The street and the car are heavy, and the car needs time to drive down the road. */
test.setTimeout(360_000)

/**
 * Chance picks what the examiner asks for: 0.2 is left, pull up, left, the first exit
 * and a bay on the left; 0.5 is right, go on, ahead, the second exit and a bay on the right.
 * Only for a road that is ready: three.js tells textures and models apart by random names, and
 * mixes them up without chance.
 */
const askFor = (page: Page, chance: number) =>
  page.evaluate((pick) => {
    const { random } = Math
    Math.random = () => pick
    Object.assign(window, {
      backToChance: () => {
        Math.random = random
      },
    })
  }, chance)

async function openRoad(page: Page) {
  await page.addInitScript(observeThree)
  await page.goto('/road')
  await expect(page.getByText('The road is ready.')).toBeVisible({ timeout: 60_000 })
}

/** Whether a part of the world, by the start of its name in the model, is there to be drawn. */
const isInWorld = (page: Page, part: string) =>
  page.evaluate((part) => {
    let found = false
    // biome-ignore lint/suspicious/noExplicitAny: a three.js scene reached from inside the page
    ;(window as any).__view.scene.traverse((node: { name: string }) => {
      if (node.name.startsWith(part)) found = true
    })
    return found
  }, part)

const faults = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)
}

const DRIVES = [
  {
    name: 'all five instructions followed',
    chance: 0.5,
    asked: [
      'road-end-right',
      's05-continue-straight',
      'lights-ahead',
      's06-second-exit',
      'centre-bay-right',
    ],
    choose: ['Go right', 'Keep driving', 'Go straight on', 'Go straight on', 'Park on the right'],
    heading: 'You followed all five instructions',
    did: [
      'Correct: You turned right.',
      'Correct: You drove on along the road.',
      'Correct: You went straight on.',
      'Correct: You took the second exit.',
      'Correct: You parked on the right.',
    ],
  },
  {
    name: 'the first instruction missed',
    chance: 0.2,
    asked: [
      's05-end-of-road-left',
      's05-pull-up-left',
      's06-traffic-lights-left',
      'roundabout-first-exit',
      'centre-bay-left',
    ],
    choose: ['Go right', 'Stop at the side of the road', 'Go left', 'Go left', 'Park on the left'],
    heading: 'You followed four instructions',
    did: [
      'Not what the examiner asked: You turned right.',
      'Correct: You pulled up on the left.',
      'Correct: You turned left.',
      'Correct: You took the first exit.',
      'Correct: You parked on the left.',
    ],
  },
]

for (const { name, chance, asked, choose, heading, did } of DRIVES)
  test(`the car drives: ${name}`, async ({ page }) => {
    await openRoad(page)
    await askFor(page, chance)
    expect(await faults(page)).toEqual([])
    await page.getByRole('button', { name: /^Let the car drive/ }).press('Enter')
    for (const [i, choice] of choose.entries()) {
      // The examiner only speaks again once the car has gone through the lights.
      if (i === 3)
        await expect(page.getByText('The lights are green.')).toBeAttached({ timeout: 60_000 })
      await button(page, choice).press('Enter', { timeout: 90_000 })
    }
    await expect(page.getByRole('heading', { name: heading })).toBeFocused({ timeout: 60_000 })
    for (const id of asked) await expect(page.getByText(line(id).text)).toBeVisible()
    for (const text of did) await expect(page.getByText(text, { exact: true })).toBeVisible()
    expect(await faults(page)).toEqual([])

    // The world grew to the test centre on the way. A second visit begins in the street again.
    expect(await isInWorld(page, 'arm-')).toBe(true)
    await page.evaluate('backToChance()')
    await page.getByRole('link', { name: 'Home' }).last().click()
    await expect(page.getByRole('img', { name: 'The road ahead' })).toBeHidden()
    await page.goBack()
    await expect(page.getByText('The road is ready.')).toBeVisible({ timeout: 60_000 })
    expect(await isInWorld(page, 'arm-')).toBe(false)
    expect(await isInWorld(page, 'street-')).toBe(true)
  })

test('the learner drives with the keyboard', async ({ page }) => {
  await openRoad(page)
  await button(page, 'Drive it yourself').press('Enter')
  const road = page.getByRole('group', { name: 'Driving' })
  await expect(road).toBeFocused()
  const speed = road.locator('.tabular-nums')
  await expect(speed).toHaveText('0')

  await page.keyboard.press('q')
  await expect(page.getByText('Left indicator on.')).toBeAttached()
  await page.keyboard.down('ArrowUp')
  await expect.poll(async () => Number(await speed.textContent())).toBeGreaterThan(5)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.down('ArrowDown')
  await expect(speed).toHaveText('0')
  await page.keyboard.up('ArrowDown')

  // The driving keys must go on working after a button was used.
  await button(page, 'Show the words').click()
  await expect(page.getByText(line('s05-move-off').text)).toBeVisible()
  await expect(road).toBeFocused()
  await page.getByRole('link', { name: 'Leave' }).click()
  await expect(page).toHaveURL('/')
})
