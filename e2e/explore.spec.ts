import { button, carArrived, expect, finishRecording, openExplorer, test } from './support/app'
import { line, vocabularyByPart } from './support/content'
import { tapPart } from './support/three'

const word = vocabularyByPart.get('battery')
if (!word) throw new Error('No word for the battery')

test('home to a word under the bonnet, heard and said @wide', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Explore the car' }).click()
  await expect(page).toHaveURL('/explore')
  await carArrived(page)

  const bonnet = button(page, 'Under the bonnet')
  await bonnet.click()
  await expect(bonnet).toHaveAttribute('aria-pressed', 'true')

  const sound = page.waitForResponse((r) => r.url().endsWith(`/audio/${word.wordLineId}.mp3`))
  await tapPart(page, 'battery')
  expect([200, 206]).toContain((await sound).status())

  await expect(page.getByRole('heading', { name: word.word })).toBeVisible()
  await expect(page.getByText(`/${word.ipa}/`)).toBeVisible()
  await expect(page.getByText(word.meaningEn)).toBeVisible()
  await expect(page.getByText(`“${line(word.sentenceLineIds[0] as string).text}”`)).toBeVisible()

  await button(page, 'Speak').click()
  await expect(page.getByRole('heading', { name: 'What happens to your voice?' })).toBeFocused()
  await button(page, 'Agree and start recording').click()
  await finishRecording(page)
  await expect(page.getByText(/^Score \d+$/)).toBeVisible()
  await expect(button(page, 'Say it again')).toBeVisible()
})

test('a part can be chosen from the list instead of tapping @wide', async ({ page }) => {
  await openExplorer(page)
  await button(page, 'List of parts').click()
  await page.getByRole('dialog').getByRole('button', { name: word.word, exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: word.word })).toBeVisible()
  await expect(button(page, 'Under the bonnet')).toHaveAttribute('aria-pressed', 'true')
})

test('the bonnet view chosen while the car is loading opens the bonnet', async ({ page }) => {
  test.fail(true, 'Bug: the view is selected, but the bonnet stays shut once the car arrives')
  let arrive = () => {}
  const held = new Promise<void>((resolve) => {
    arrive = resolve
  })
  await page.route('**/models/car.glb', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/explore')
  await button(page, 'Under the bonnet').click()
  arrive()
  await carArrived(page)
  await tapPart(page, 'battery')
})
