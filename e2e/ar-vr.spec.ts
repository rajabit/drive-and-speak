// biome-ignore-all lint/suspicious/noExplicitAny: three.js objects reached from inside the page
import type { Page } from '@playwright/test'
import { button, carArrived, expect, finishRecording, test } from './support/app'
import { fakeEighthWall } from './support/eighth-wall'
import { simulateRoom } from './support/room'
import { spotOf, tapAt, tapPart, viewSettled } from './support/three'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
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

test.describe('AR on an iPhone', () => {
  test.use({
    userAgent: IPHONE,
    consent: true,
    permissions: ['camera', 'microphone', 'accelerometer', 'gyroscope', 'magnetometer'],
  })

  // Only Safari on Apple's phones and tablets says yes to this.
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      const supports = DOMTokenList.prototype.supports
      DOMTokenList.prototype.supports = function (token) {
        return token === 'ar' || supports.call(this, token)
      }
    }),
  )

  const placeOf = (page: Page) =>
    page.evaluate(() => {
      let node: any
      ;(window as any).__view.scene.traverse((object: any) => {
        if (!node && String(object.userData.name ?? object.name).startsWith('part__')) node = object
      })
      node.updateWorldMatrix(true, false)
      const [x, , z, , , , , , , , , , ...at] = node.matrixWorld.elements as number[]
      return {
        size: Math.hypot(x as number, z as number),
        turn: Math.atan2(z as number, x as number),
        at,
      }
    })

  const eyeOf = (page: Page) =>
    page.evaluate(() => (window as any).__view.camera.position.toArray() as number[])

  test('teaches the parts as on an Android phone', async ({ page }) => {
    await fakeEighthWall(page)
    await page.goto('/')
    await page.getByRole('link', { name: /^AR: the car in your room/ }).click()
    await carArrived(page)
    await viewSettled(page)
    const home = await placeOf(page)
    const eye = await eyeOf(page)
    await button(page, 'See it in your room (AR)').click()
    await expect(page.getByText(/^Tap to put the car here. It needs about 4 metres/)).toBeVisible()
    await expect(page.getByRole('link', { name: /Niantic Spatial/ })).toBeVisible()
    await page.touchscreen.tap(187, 400)
    await expect(
      page.getByText('Tap a part to learn its name. Drag to turn the car.'),
    ).toBeVisible()

    await tapPart(page, 'bonnet')
    await expect(page.getByRole('heading', { name: 'bonnet' })).toBeVisible()
    await button(page, 'Speak').click()
    await finishRecording(page)
    await expect(page.getByText(/^Score \d+$/)).toBeVisible()

    // A button does not also tap the car or turn it.
    const before = await placeOf(page)
    await button(page, 'Table-top').click()
    await expect.poll(async () => (await placeOf(page)).size / before.size).toBeCloseTo(0.1, 2)
    await button(page, 'Real size').click()
    await expect.poll(async () => (await placeOf(page)).size / before.size).toBeCloseTo(1, 2)
    expect((await placeOf(page)).turn).toBeCloseTo(before.turn, 3)

    await page.mouse.move(100, 200)
    await page.mouse.down()
    await page.mouse.move(250, 200, { steps: 5 })
    await page.mouse.up()
    await expect
      .poll(async () => Math.abs((await placeOf(page)).turn - before.turn))
      .toBeGreaterThan(0.5)

    await button(page, 'Close').click()
    await button(page, 'Move the car').click()
    await expect(page.getByText(/^Tap to put the car here/)).toBeVisible()
    await button(page, 'Exit').click()
    await expect(button(page, 'See it in your room (AR)')).toBeVisible()
    await expect(page.locator('canvas')).toHaveCount(1)
    expect((await placeOf(page)).at).toEqual(home.at)
    // The ordinary view looks at the car as it did before.
    await expect
      .poll(async () =>
        (await eyeOf(page)).every((n, i) => Math.abs(n - (eye[i] as number)) < 0.05),
      )
      .toBe(true)
  })

  test('the real engine finds the floor and puts the car on it', async ({ page }) => {
    await page.addInitScript(simulateRoom)
    await page.goto('/explore')
    await carArrived(page)
    await button(page, 'See it in your room (AR)').click()
    await expect(page.getByText(/^Tap to put the car here/)).toBeVisible()
    await page.touchscreen.tap(187, 400)
    // Real tracking always trembles a little, so there is no waiting for the car to stand still.
    await expect
      .poll(async () => {
        const spot = await spotOf(page, 'bonnet')
        if (spot) await tapAt(page, spot)
        return page.getByRole('heading', { name: 'bonnet' }).isVisible()
      })
      .toBe(true)
    expect((await placeOf(page)).size).toBeCloseTo(1, 2)
  })

  test("offers Apple's viewer when the engine does not load", async ({ page, request }) => {
    await page.route('**/8thwall/xr.js', (route) => route.abort())
    await page.goto('/explore')
    await carArrived(page)
    await button(page, 'See it in your room (AR)').click()
    await expect(page.getByText('The room view did not open. Try again.')).toBeVisible()
    await expect(button(page, 'See it in your room (AR)')).toBeEnabled()

    const link = page.getByRole('link', { name: 'Open the AR viewer' })
    await expect(link).toHaveAttribute('rel', 'ar')
    // Without a picture as its only element, Safari would leave the page instead.
    expect(await link.evaluate((a) => [...a.children].map((c) => c.tagName))).toEqual(['IMG'])
    const file = await request.get((await link.getAttribute('href')) as string)
    expect(file.headers()['content-type']).toBe('model/vnd.usdz+zip')
    expect((await file.body()).subarray(0, 2).toString()).toBe('PK')

    await button(page, 'Stay here').click()
    await expect(link).toBeHidden()
  })
})

test('the way to VR is on the home screen and explained @wide', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /^VR: sit in the car/ }).click()
  await expect(page.getByRole('heading', { name: 'VR', exact: true })).toBeVisible()
  await expect(page.getByText(/open this page in the browser of a VR headset/)).toBeVisible()
})
