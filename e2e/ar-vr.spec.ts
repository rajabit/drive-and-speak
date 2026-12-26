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

test.describe('an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  })
  test("opens the car in Apple's viewer", async ({ page, request }) => {
    // Only Safari on Apple's phones and tablets says yes to this.
    await page.addInitScript(() => {
      const supports = DOMTokenList.prototype.supports
      DOMTokenList.prototype.supports = function (token) {
        return token === 'ar' || supports.call(this, token)
      }
    })
    await page.goto('/')
    await page.getByRole('link', { name: /^AR: the car in your room/ }).click()
    const link = page.getByRole('link', { name: 'Open the AR viewer' })
    await expect(link).toHaveAttribute('rel', 'ar')
    // Without a picture as its only element, Safari would leave the page instead.
    expect(await link.evaluate((a) => [...a.children].map((c) => c.tagName))).toEqual(['IMG'])
    const file = await request.get((await link.getAttribute('href')) as string)
    expect(file.headers()['content-type']).toBe('model/vnd.usdz+zip')
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK')
  })
})

test('the way to VR is on the home screen and explained @wide', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /^VR: sit in the car/ }).click()
  await expect(page.getByRole('heading', { name: 'VR', exact: true })).toBeVisible()
  await expect(page.getByText(/open this page in the browser of a VR headset/)).toBeVisible()
})
