import type { PartId, SceneNode } from '@ds/contracts'
import type { Page } from '@playwright/test'
import { button, finishRecording } from './app'
import { safetyQuestions, scenes } from './content'
import { lookForAndTap } from './three'

/** Where the learner is in a whole test, as the app saves it. */
export const savedRun = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('ds-drive-run') ?? 'null')?.run ?? null)

/**
 * Plays the saved whole test with right answers until `until` says to stop or the
 * report opens. Returns the scene numbers it went through.
 */
export async function playTest(page: Page, until: (sceneNumber: number) => boolean = () => false) {
  const seen = new Set<number>()
  while (!new URL(page.url()).pathname.startsWith('/report')) {
    const run = await savedRun(page)
    if (!run) {
      // Nothing is saved before the first scene, nor once the test is over.
      await page.waitForFunction(
        () => location.pathname === '/report' || localStorage.getItem('ds-drive-run') !== 'null',
      )
      continue
    }
    const scene = scenes.find(({ id }) => id === run.sceneIds[run.sceneIndex])
    if (!scene) throw new Error('Unknown scene')
    seen.add(scene.number)
    if (until(scene.number)) break
    await step(page, run, scene.nodes[run.nodeId] as SceneNode)
  }
  return [...seen]
}

type Control = 'choose' | 'speak' | 'continue' | 'tap' | 'left'

/** Waits for the next thing the learner can do, then does it. */
async function step(
  page: Page,
  run: { nodeId: string; questionId: string | null },
  node: SceneNode,
) {
  const labels = node.type === 'choose' ? node.options.map((option) => option.label) : []
  const handle = await page.waitForFunction(
    ({ labels, nodeId }) => {
      if (location.pathname !== '/drive') return 'left'
      const saved = JSON.parse(localStorage.getItem('ds-drive-run') ?? 'null')?.run
      // The test moved on by itself: look again.
      if (saved && saved.nodeId !== nodeId) return 'left'
      const enabled = [...document.querySelectorAll('button')].filter(
        (b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true',
      )
      const named = (name: string) => enabled.some((b) => b.textContent?.trim() === name)
      if (named('Continue')) return 'continue'
      if (named('Answer')) return 'speak'
      if (labels.some((label) => enabled.some((b) => b.textContent?.endsWith(label))))
        return 'choose'
      if (document.body.textContent?.includes('Tap the right control in the car.')) return 'tap'
      return false
    },
    { labels, nodeId: run.nodeId },
    { timeout: 60_000, polling: 100 },
  )
  const control = (await handle.jsonValue()) as Control
  if (control === 'left') return
  if (control === 'continue') return button(page, 'Continue').click()
  if (control === 'speak') {
    await button(page, 'Answer').click()
    await finishRecording(page)
    // Saved once scored: until then this same question is still the current one.
    await page.waitForFunction(
      (before) => {
        const saved = JSON.parse(localStorage.getItem('ds-drive-run') ?? 'null')?.run
        return !saved || saved.events.length > before
      },
      (run as unknown as { events: unknown[] }).events.length,
    )
    return
  }
  if (control === 'choose' && node.type === 'choose') {
    const right = node.options.find((option) => option.correct)
    await page.getByRole('button', { name: new RegExp(`${right?.label}$`) }).click()
  }
  if (control === 'tap') {
    const parts =
      node.type === 'tap-part'
        ? node.partIds
        : safetyQuestions.find(({ id }) => id === run.questionId)?.partIds
    await lookForAndTap(page, parts?.[0] as PartId)
  }
  await page.waitForFunction(
    (before) => {
      const saved = JSON.parse(localStorage.getItem('ds-drive-run') ?? 'null')?.run
      return !saved || saved.events.length > before
    },
    (run as unknown as { events: unknown[] }).events.length,
  )
}
