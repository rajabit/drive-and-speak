import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, test } from './support/app'
import { line } from './support/content'

/** The street and the car are heavy, and the car needs time to drive down the road. */
test.setTimeout(210_000)

/**
 * Chance picks what the examiner asks for: 0.2 is left, pull up, left; 0.5 is right, go on, ahead.
 * Only for a road that is ready: three.js tells textures and models apart by random names, and
 * mixes them up without chance.
 */
const askFor = (page: Page, chance: number) =>
  page.evaluate((pick) => {
    Math.random = () => pick
  }, chance)

async function openRoad(page: Page) {
  await page.goto('/road')
  await expect(page.getByText('The road is ready.')).toBeVisible({ timeout: 60_000 })
}

const faults = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)
}

const DRIVES = [
  {
    name: 'all three instructions followed',
    chance: 0.5,
    asked: ['road-end-right', 's05-continue-straight', 'lights-ahead'],
    choose: ['Go right', 'Keep driving', 'Go straight on'],
    heading: 'You followed all three instructions',
    did: [
      'Correct: You turned right.',
      'Correct: You drove on along the road.',
      'Correct: You went straight on.',
    ],
  },
  {
    name: 'the first instruction missed',
    chance: 0.2,
    asked: ['s05-end-of-road-left', 's05-pull-up-left', 's06-traffic-lights-left'],
    choose: ['Go right', 'Stop at the side of the road', 'Go left'],
    heading: 'You followed two instructions',
    did: [
      'Not what the examiner asked: You turned right.',
      'Correct: You pulled up on the left.',
      'Correct: You turned left.',
    ],
  },
]

for (const { name, chance, asked, choose, heading, did } of DRIVES)
  test(`the car drives: ${name}`, async ({ page }) => {
    await openRoad(page)
    await askFor(page, chance)
    expect(await faults(page)).toEqual([])
    await page.getByRole('button', { name: /^Let the car drive/ }).press('Enter')
    for (const choice of choose) await button(page, choice).press('Enter', { timeout: 90_000 })
    await expect(page.getByText('The lights are green.')).toBeAttached({ timeout: 60_000 })
    await expect(page.getByRole('heading', { name: heading })).toBeFocused({ timeout: 60_000 })
    for (const id of asked) await expect(page.getByText(line(id).text)).toBeVisible()
    for (const text of did) await expect(page.getByText(text, { exact: true })).toBeVisible()
    expect(await faults(page)).toEqual([])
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
