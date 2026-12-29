import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { button, expect, test } from './support/app'
import { line } from './support/content'

/** The street and the car are heavy, and the car needs time to drive down the road. */
test.setTimeout(150_000)

/**
 * Chance picks what the examiner asks for: below 0.5 is left and pull up, above is right and go on. Only for a road that is ready:
 * three.js tells textures and models apart by random names, and mixes them up without chance.
 */
const askFor = (page: Page, way: 'left' | 'right') =>
  page.evaluate(
    (pick) => {
      Math.random = () => pick
    },
    way === 'left' ? 0.2 : 0.8,
  )

async function openRoad(page: Page) {
  await page.goto('/road')
  await expect(page.getByText('The road is ready.')).toBeVisible({ timeout: 60_000 })
}

const faults = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  return violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)
}

for (const [asked, chosen, after, heading] of [
  ['right', 'right', 'Keep driving', 'You followed both instructions'],
  ['left', 'right', 'Stop at the side of the road', 'You followed one instruction'],
] as const)
  test(`the car drives: asked for ${asked}, chose ${chosen}, then ${after}`, async ({ page }) => {
    await openRoad(page)
    await askFor(page, asked)
    expect(await faults(page)).toEqual([])
    await page.getByRole('button', { name: /^Let the car drive/ }).press('Enter')
    await button(page, chosen === 'right' ? 'Go right' : 'Go left').press('Enter', {
      timeout: 60_000,
    })
    await button(page, after).press('Enter', { timeout: 60_000 })
    await expect(page.getByRole('heading', { name: heading })).toBeFocused({ timeout: 60_000 })
    const said = line(asked === 'left' ? 's05-end-of-road-left' : 'road-end-right').text
    await expect(page.getByText(said)).toBeVisible()
    await expect(page.getByText(`You turned ${chosen}.`)).toBeVisible()
    const next = asked === 'left' ? 's05-pull-up-left' : 's05-continue-straight'
    await expect(page.getByText(line(next).text)).toBeVisible()
    const did = asked === 'left' ? 'You pulled up on the left.' : 'You drove on along the road.'
    await expect(page.getByText(did)).toBeVisible()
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
