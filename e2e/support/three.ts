// biome-ignore-all lint/suspicious/noExplicitAny: three.js objects reached from inside the page
import type { PartId } from '@ds/contracts'
import { expect, type Page } from '@playwright/test'

/**
 * Runs in the page before the app. three.js reports each renderer to its browser
 * extension; standing in for it gives the tests the scene and the camera on screen.
 */
export function observeThree() {
  const hook = new EventTarget()
  Object.assign(window, { __THREE_DEVTOOLS__: hook })
  hook.addEventListener('observe', (event) => {
    const renderer = (event as CustomEvent).detail
    if (!renderer?.isWebGLRenderer) return
    const render = renderer.render
    renderer.render = function (scene: unknown, camera: { isPerspectiveCamera?: boolean }) {
      // The simulated room is drawn on a canvas that is not on the page.
      const onPage = renderer.domElement.isConnected
      if (onPage && !renderer.getRenderTarget() && camera.isPerspectiveCamera)
        Object.assign(window, { __view: { scene, camera, canvas: renderer.domElement } })
      return render.call(this, scene, camera)
    }
  })
}

export type Spot = { x: number; y: number }

/**
 * A place on screen where a finger would land on the part itself: not hidden by
 * the car, not under a button or sign. Null when there is none in this view.
 * Needs the development server, whose copy of three.js the app is using.
 */
export async function spotOf(page: Page, part: PartId): Promise<Spot | null> {
  return (await spotsOf(page, part))[0] ?? null
}

/** Several such places, spread over the part, nearest its middle first. */
export function spotsOf(page: Page, part: PartId): Promise<Spot[]> {
  return page.evaluate(async (part) => {
    const view = (window as any).__view
    if (!view) return []
    const url = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => /\/deps\/three\.js/.test(name))
    const three = await import(/* @vite-ignore */ url as string)
    const { scene, camera, canvas } = view
    const box = canvas.getBoundingClientRect()
    const partOf = (object: any): string | null => {
      for (let node = object; node; node = node.parent) {
        // GLTFLoader names the pieces of a mesh `part__horn_1`, so the id stops at `_`.
        const found = /^part__([a-z0-9-]+)/.exec(node.userData.name ?? node.name)
        if (found) return found[1] as string
      }
      return null
    }
    const meshes: any[] = []
    scene.traverse((object: any) => {
      if (object.isMesh && partOf(object) === part) meshes.push(object)
    })
    const points: { x: number; y: number }[] = []
    for (const mesh of meshes) {
      const positions = mesh.geometry.attributes.position
      mesh.geometry.computeBoundingBox()
      const middle = mesh.geometry.boundingBox.getCenter(new three.Vector3())
      const step = Math.max(1, Math.floor(positions.count / 80))
      for (let i = 0; i < positions.count; i += step) {
        const point = new three.Vector3().fromBufferAttribute(positions, i)
        // Pulled inwards: a tap on the very edge can fall either side.
        point.lerp(middle, 0.15).applyMatrix4(mesh.matrixWorld).project(camera)
        if (point.z > 1 || Math.abs(point.x) > 0.98 || Math.abs(point.y) > 0.98) continue
        points.push({ x: point.x, y: point.y })
      }
    }
    const centre = {
      x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
      y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
    }
    const off = (p: { x: number; y: number }) => Math.hypot(p.x - centre.x, p.y - centre.y)
    points.sort((a, b) => off(a) - off(b))
    const raycaster = new three.Raycaster()
    const spots: { x: number; y: number }[] = []
    for (const point of points) {
      if (spots.length === 8) break
      const x = box.left + ((point.x + 1) / 2) * box.width
      const y = box.top + ((1 - point.y) / 2) * box.height
      // In AR on an iPhone, taps land on an empty layer over the car.
      const top = document.elementFromPoint(x, y)
      if (top !== canvas && top?.id !== 'ar-overlay') continue
      raycaster.setFromCamera(new three.Vector2(point.x, point.y), camera)
      const hit = raycaster.intersectObject(scene, true).find(({ object }: any) => {
        if (partOf(object)) return true
        return object.isMesh && ![object.material].flat().every((m: any) => m.transparent)
      })
      if (!hit || partOf(hit.object) !== part) continue
      if (spots.every((spot) => Math.hypot(spot.x - x, spot.y - y) > 12)) spots.push({ x, y })
    }
    return spots
  }, part)
}

export async function tapAt(page: Page, { x, y }: Spot) {
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0)
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

/** Taps a part that the current view should show, once it has stopped moving there. */
export async function tapPart(page: Page, part: PartId) {
  let spot: Spot | null = null
  let last = ''
  await expect
    .poll(
      async () => {
        await viewSettled(page)
        spot = await spotOf(page, part)
        const still = spot !== null && JSON.stringify(spot) === last
        last = JSON.stringify(spot)
        return still
      },
      // Long enough between looks for a swinging bonnet to have moved.
      { message: `${part} on screen`, intervals: [400] },
    )
    .toBe(true)
  await tapAt(page, spot as unknown as Spot)
}

/** In the driving test the learner stays put: turn the head until the part can be tapped. */
export async function lookForAndTap(page: Page, part: PartId) {
  await page.getByRole('button', { name: 'Face forwards' }).click()
  // Down first, where the controls are, all the way to each shoulder; then level.
  const sweep = (key: string, times: number) => Array<string>(times).fill(key)
  const round = [...sweep('ArrowRight', 9), ...sweep('ArrowLeft', 18), ...sweep('ArrowRight', 9)]
  const turns = ['ArrowDown', 'ArrowDown', ...round, 'ArrowUp', 'ArrowUp', ...round]
  for (const turn of ['', ...turns]) {
    if (turn) await page.locator('body').press(turn)
    await viewSettled(page)
    const spot = await spotOf(page, part)
    if (spot) return tapAt(page, spot)
  }
  throw new Error(`Cannot find ${part} from the driver's seat`)
}

/** Waits until the camera has stopped turning. */
export async function viewSettled(page: Page) {
  await page.evaluate(() => Object.assign(window, { __pose: null }))
  await page.waitForFunction(
    () => {
      const view = (window as any).__view
      if (!view) return false
      const now = view.camera.matrixWorld.elements.map((n: number) => n.toFixed(3)).join()
      const before = (window as any).__pose
      Object.assign(window, { __pose: now })
      return now === before
    },
    undefined,
    { polling: 80 },
  )
}
