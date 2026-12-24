import { button, carArrived, expect, openExplorer, test } from './support/app'
import { spotOf, tapAt, viewSettled } from './support/three'

// Each of these is a bug that is still there. Once fixed, the test "fails": take the mark off.

test('losing the connection before a screen is loaded leaves a message', async ({
  page,
  context,
}) => {
  test.fail(true, 'Bug: the page goes blank, with no message and no way back')
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Explore the car' }).click()
  await expect(page).toHaveURL('/explore')
  await expect(page.locator('#root')).not.toBeEmpty({ timeout: 3000 })
})

test('an address that does not exist leaves a way home', async ({ page }) => {
  test.fail(true, 'Bug: the page is blank')
  await page.goto('/no-such-page')
  await expect(page.getByRole('link').first()).toBeVisible({ timeout: 3000 })
})

test('the word card can be closed with text at 200%', async ({ page }) => {
  test.fail(true, 'Bug: the card is wider than the phone, and its Close button is off screen')
  await openExplorer(page, '/explore?part=coolant-reservoir')
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  await expect(button(page, 'Close')).toBeInViewport({ ratio: 1, timeout: 3000 })
})

test('closing the word card keeps the keyboard’s place', async ({ page }) => {
  test.fail(true, 'Bug: focus falls back to the top of the page')
  await openExplorer(page, '/explore?part=horn')
  await button(page, 'Close').press('Enter')
  await expect(button(page, 'Close')).toBeHidden()
  await expect(page.locator('body')).not.toBeFocused({ timeout: 3000 })
})

test('the exhaust pipe is in sight once the practice round shows it', async ({ page }) => {
  test.fail(true, 'Bug: the camera leaves the highlighted pipe at the very edge or out of view')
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
