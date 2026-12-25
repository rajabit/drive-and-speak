import { button, carArrived, expect, openExplorer, test } from './support/app'
import { spotOf, tapAt, viewSettled } from './support/three'

test('losing the connection before a screen is loaded leaves a message', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Explore the car' }).click()
  await expect(page).toHaveURL('/explore')
  await expect(page.locator('#root')).not.toBeEmpty({ timeout: 3000 })
})

test('an address that does not exist leaves a way home', async ({ page }) => {
  await page.goto('/no-such-page')
  await expect(page.getByRole('link').first()).toBeVisible({ timeout: 3000 })
})

test('the word card can be closed with text at 200%', async ({ page }) => {
  await openExplorer(page, '/explore?part=coolant-reservoir')
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  await expect(button(page, 'Close')).toBeInViewport({ ratio: 1, timeout: 3000 })
})

test('closing the word card keeps the keyboard’s place', async ({ page }) => {
  await openExplorer(page, '/explore?part=horn')
  await button(page, 'Close').press('Enter')
  await expect(button(page, 'Close')).toBeHidden()
  await expect(page.locator('body')).not.toBeFocused({ timeout: 3000 })
})

test('the exhaust pipe is in sight once the practice round shows it', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/quiz')
  // Which questions come up is chance: skip on until this one does.
  const wanted = page.getByText('Show me the exhaust pipe.')
  while (!(await wanted.isVisible())) {
    const again = button(page, 'Another round')
    if (await again.isVisible()) await again.click()
    else await button(page, 'Skip this question').click()
  }
  await carArrived(page)
  await viewSettled(page)
  const box = await page.locator('canvas').boundingBox()
  if (!box) throw new Error('No car')
  // Any other part, so that the app shows the answer.
  for (const [fx, fy] of [
    [0.35, 0.55],
    [0.5, 0.5],
    [0.65, 0.55],
    [0.5, 0.7],
  ] as const) {
    await tapAt(page, { x: box.x + box.width * fx, y: box.y + box.height * fy })
    if (await page.getByText('Not that one.').isVisible()) break
  }
  await expect(page.getByText('Now tap the highlighted part.')).toBeVisible()
  await viewSettled(page)
  expect(await spotOf(page, 'exhaust-pipe')).not.toBeNull()
})

test('the dipstick can be tapped, though its lower half is hidden', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/quiz')
  const wanted = page.getByText('Show me the dipstick.')
  while (!(await wanted.isVisible())) {
    const again = button(page, 'Another round')
    if (await again.isVisible()) await again.click()
    else await button(page, 'Skip this question').click()
  }
  await carArrived(page)
  await viewSettled(page)
  const bonnet = await spotOf(page, 'bonnet')
  if (bonnet) await tapAt(page, bonnet)
  await expect(page.getByText('Now tap the highlighted part.')).toBeVisible()
  await viewSettled(page)
  const dipstick = await spotOf(page, 'dipstick')
  if (dipstick) await tapAt(page, dipstick)
  await expect(page.getByText("That's right.")).toBeVisible()
})
