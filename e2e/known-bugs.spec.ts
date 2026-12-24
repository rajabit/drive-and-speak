import { button, expect, openExplorer, test } from './support/app'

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
