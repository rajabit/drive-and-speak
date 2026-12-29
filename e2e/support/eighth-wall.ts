// biome-ignore-all lint/suspicious/noExplicitAny: stands in for an engine without types
import type { Page } from '@playwright/test'

/**
 * Stands in for the 8th Wall engine, which needs a real room to find its place in: a phone held still
 * 1.5 m above the floor, looking down a little. Whether the real engine finds the floor, only
 * an iPhone can tell.
 */
export function fakeEighthWall(page: Page) {
  return page.route('**/8thwall/xr.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: `(${engine})()` }),
  )
}

function engine() {
  let modules: any[] = []
  let frame = 0
  let lens = Number.NaN
  const down = (25 * Math.PI) / 180
  const every = (name: string, value?: unknown) => {
    for (const module of [...modules]) module[name]?.(value)
  }
  const near = 0.05
  const far = 120
  ;(window as any).XR8 = {
    loadChunk: async () => {},
    addCameraPipelineModules: (more: any[]) => modules.push(...more),
    clearCameraPipelineModules: () => {
      modules = []
    },
    run({ canvas }: { canvas: HTMLCanvasElement }) {
      every('onCameraStatusChange', { status: 'hasVideo' })
      const tick = () => {
        frame = requestAnimationFrame(tick)
        const tall = 1 / Math.tan((60 * Math.PI) / 360)
        // Like the real engine, which knows no lens before it knows the size of the picture.
        const wide = (tall * canvas.height) / canvas.width / lens
        const depth = (far + near) / (near - far)
        const reality = {
          position: { x: 0, y: 1.5, z: 0 },
          rotation: { x: Math.sin(-down / 2), y: 0, z: 0, w: Math.cos(down / 2) },
          // biome-ignore format: a matrix, one column a line
          intrinsics: [
            wide, 0, 0, 0,
            0, tall, 0, 0,
            0, 0, depth, -1,
            0, 0, (2 * far * near) / (near - far), 0,
          ],
          trackingStatus: 'NORMAL',
        }
        every('onUpdate', { processCpuResult: { reality } })
        every('onRender')
      }
      frame = requestAnimationFrame(tick)
    },
    stop: () => cancelAnimationFrame(frame),
    GlTextureRenderer: { pipelineModule: () => ({ name: 'picture' }) },
    XrController: {
      configure() {},
      updateCameraProjectionMatrix({ cam }: any) {
        lens = cam.pixelRectWidth > 0 && cam.pixelRectHeight > 0 ? 1 : Number.NaN
      },
      pipelineModule: () => ({ name: 'reality' }),
      hitTest: () => [],
    },
  }
  window.dispatchEvent(new Event('xrloaded'))
}
