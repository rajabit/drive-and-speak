import { button, expect, test } from './support/app'

const firefox = 'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0'

test.describe('a phone browser without AR', () => {
  test.use({ userAgent: firefox })
  test('says why, and offers Chrome', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: /^AR: the car in your room/ }).click()
    await expect(page.getByText(/This browser cannot show the car in your room/)).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open in Chrome' })).toHaveAttribute(
      'href',
      /^intent:.*\/explore#Intent;scheme=http;package=com\.android\.chrome;end$/,
    )
    await button(page, 'Stay here').click()
    await expect(page.getByRole('link', { name: 'Open in Chrome' })).toBeHidden()
    await button(page, 'See it in your room (AR)').click()
    await expect(page.getByRole('link', { name: 'Open in Chrome' })).toBeVisible()
  })
})

test('the way to VR is on the home screen and explained @wide', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /^VR: sit in the car/ }).click()
  await expect(page.getByRole('heading', { name: 'VR', exact: true })).toBeVisible()
  await expect(page.getByText(/open this page in the browser of a VR headset/)).toBeVisible()
})
