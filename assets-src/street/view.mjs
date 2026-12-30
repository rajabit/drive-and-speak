/**
 * Opens the street and all beyond it in Chromium, through the app's own code, without the learner's
 * car, and photographs them.
 *
 *   node view.mjs around          stage 7: what the glass and the learner's car reflect
 *   node view.mjs <folder> [names]   pictures from the learner's eye, with draw calls and triangles;
 *                                 `cw-*` stands for all names that start so
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const web = join(import.meta.dirname, '../../apps/web')
const { createServer } = await import(
  pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite')).href
)
const { chromium } = createRequire(join(web, '../../node_modules/.pnpm/node_modules/'))(
  'playwright-core',
)
const [mode, only = ''] = process.argv.slice(2)
const PORT = Number(process.env.WEB_PORT ?? 5193)

const PAGE = `<!doctype html><body style="margin:0"><div id="root" style="width:100vw;height:100vh"></div>
<script type="module" src="/@id/street-view"></script>`
const SCRIPT = `
import { Canvas, useThree } from '@react-three/fiber'
import { createElement as h, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import * as THREE from 'three'
import { placesFrom } from '/src/features/sim/places.ts'
import { useSim } from '/src/features/sim/store.ts'
import { World } from '/src/features/sim/world/World.tsx'
const q = new URLSearchParams(location.search)
function Ready() {
  const state = useThree()
  useEffect(() => { Object.assign(window, { state, THREE, useSim, placesFrom }) })
  return null
}
// As in SimCanvas.tsx
const gl = { preserveDrawingBuffer: true, toneMapping: THREE[(q.get('tone') ?? 'ACESFilmic') + 'ToneMapping'], toneMappingExposure: Number(q.get('exposure') ?? 1.6) }
createRoot(document.getElementById('root')).render(
  h(Canvas, { dpr: 1, frameloop: 'never', camera: { near: 0.1, far: 400 }, gl },
    h(Suspense, { fallback: null }, h(World), h(Ready))))`

const server = await createServer({
  root: web,
  logLevel: 'error',
  // Its own cache, so that it never disturbs a dev server of the same folder
  cacheDir: join(import.meta.dirname, 'out/vite'),
  server: { port: PORT, strictPort: true, hmr: false },
  plugins: [
    {
      name: 'street-view',
      resolveId: (id) => (id === 'street-view' ? id : undefined),
      load: (id) => (id === 'street-view' ? SCRIPT : undefined),
      configureServer(s) {
        s.middlewares.use('/street-view', (_, response) => {
          response.setHeader('Content-Type', 'text/html')
          response.end(PAGE)
        })
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--enable-gpu', '--use-angle=vulkan', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)))
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto(`http://localhost:${PORT}/street-view?${process.env.QUERY ?? ''}`)
  await page.waitForFunction('window.state', null, { timeout: 60_000 })
  if (mode === 'around') await around(page)
  else await pictures(page)
} finally {
  await browser.close()
  await server.close()
}

/** The whole view from the middle of the road, as one picture. AROUND_MAX in world/sky.ts is its white. */
async function around(page) {
  const url = await page.evaluate(async () => {
    const { THREE, state } = window
    const { gl, scene } = state
    const side = 768
    const target = new THREE.WebGLRenderTarget(side, side, { type: THREE.FloatType, samples: 4 })
    const looks = [
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
    ]
    const faces = looks.map(([x, y, z]) => {
      const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 400)
      camera.position.set(0.3, 1.5, 63)
      if (y) camera.up.set(0, 0, 1)
      camera.lookAt(0.3 + x, 1.5 + y, 63 + z)
      camera.updateMatrixWorld()
      gl.setRenderTarget(target)
      gl.render(scene, camera)
      const data = new Float32Array(side * side * 4)
      gl.readRenderTargetPixels(target, 0, 0, side, side, data)
      const turn = new THREE.Matrix3().setFromMatrix4(camera.matrixWorldInverse)
      return { data, turn, look: new THREE.Vector3(x, y, z) }
    })
    gl.setRenderTarget(null)
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 512
    const draw = canvas.getContext('2d')
    const image = draw.createImageData(1024, 512)
    const ray = new THREE.Vector3()
    const p = new THREE.Vector3()
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 1024; i++) {
        const total = [0, 0, 0]
        for (const [a, b] of [
          [0.25, 0.25],
          [0.75, 0.25],
          [0.25, 0.75],
          [0.75, 0.75],
        ]) {
          const turn = ((i + a) / 1024 - 0.5) * 2 * Math.PI
          const up = (0.5 - (j + b) / 512) * Math.PI
          ray.set(Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up))
          const face = faces.reduce((m, f) => (f.look.dot(ray) > m.look.dot(ray) ? f : m))
          p.copy(ray).applyMatrix3(face.turn)
          const x = Math.min(side - 1, Math.floor((p.x / -p.z + 1) * 0.5 * side))
          const y = Math.min(side - 1, Math.floor((p.y / -p.z + 1) * 0.5 * side))
          for (let k = 0; k < 3; k++) total[k] += face.data[(y * side + x) * 4 + k] / 4
        }
        for (let k = 0; k < 3; k++) {
          const c = Math.min(1, total[k] / 1.6)
          image.data[(j * 1024 + i) * 4 + k] =
            255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
        }
        image.data[(j * 1024 + i) * 4 + 3] = 255
      }
    draw.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png')
  })
  const file = join(import.meta.dirname, 'out/around.png')
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
}

/** Pictures of the roundabout at (x, z), for a driver who arrives heading `turn` degrees from +Z towards +X. */
function round(name, x, z, turn) {
  const a = (turn * Math.PI) / 180
  /** So many metres before the middle, on the left of the road. */
  const at = (back, left, look, up = 0) => [
    x - Math.sin(a) * back + Math.cos(a) * left,
    z - Math.cos(a) * back - Math.sin(a) * left,
    turn + look,
    up,
    60,
  ]
  const views = {
    55: at(55, 1.8, 0),
    30: at(30, 1.8, 0),
    line: at(18.5, 2, 0),
    'line-right': at(18.5, 2, -55),
    'on-left': at(8.8, 8.8, 45),
    'on-ahead': at(-8.8, 8.8, -45),
    'on-right': at(-8.8, -8.8, -135),
    out: at(20, -1.8, 180),
    'out-ahead': at(-22, 1.8, 0),
    'back-in': at(-50, -1.8, 180),
  }
  return Object.fromEntries(Object.entries(views).map(([k, v]) => [`${name}-${k}`, v]))
}

/** Pictures of the test centre at (x, z), from its road, its gate, its lanes and its bays. */
function centre(name, x, z, turn, round) {
  const a = (turn * Math.PI) / 180
  /** So many metres before the middle, on the left of the lane. */
  const at = (back, left, look, up = 0) => [
    x - Math.sin(a) * back + Math.cos(a) * left,
    z - Math.cos(a) * back - Math.sin(a) * left,
    turn + look,
    up,
    60,
    round,
  ]
  const views = {
    seam: at(84, 1.8, 0),
    road: at(60, 1.8, 0),
    45: at(45, 1.8, 0),
    gate: at(27, 1.8, 0),
    lane: at(15, 1.8, 0),
    'lane-left': at(15, 1.8, 60),
    'lane-right': at(15, 1.8, -60),
    middle: at(2, 1.8, 0),
    'bay-left': at(14.5, 6, 90),
    'bay-right': at(14.5, -6, -90),
    'bay-left-out': at(14.5, 6, -90),
    far: at(-14, 1.8, 0),
    out: at(-8, -1.8, 180),
    'out-gate': at(22, -1.8, 180),
    'out-road': at(48, -1.8, 180),
  }
  return Object.fromEntries(Object.entries(views).map(([k, v]) => [`${name}-${k}`, v]))
}

/** The world as it is on the way to this roundabout, once all of it stands. */
async function growTo(page, round) {
  await page.evaluate((at) => {
    const round = at && window.placesFrom(null).find(({ x, z }) => x === at[0] && z === at[1])
    window.useSim.setState({ ready: true, round: round ?? null })
  }, round)
  await page.waitForFunction(
    () => {
      const found = []
      window.state.scene.traverse((o) => o.name === 'main__road' && found.push(o))
      // The street has other names for its road
      const others = window
        .placesFrom(window.useSim.getState().round)
        .filter((p) => p.section !== 'street')
      return found.length === others.length
    },
    null,
    { timeout: 90_000, polling: 200 },
  )
}

async function pictures(page) {
  mkdirSync(mode, { recursive: true })
  await growTo(page, null)
  /** x, z, turned to the left by, looking up by, field of view */
  const eyes = {
    z0: [2.2, 0, 0, 0, 60],
    z40: [2.2, 40, 0, 0, 60],
    z90: [2.2, 90, 0, 0, 60],
    z140: [2.2, 140, 0, 0, 60],
    z153: [2.2, 153, 0, 0, 60],
    'look-left': [2.2, 154, 80, 0, 60],
    'look-right': [2.2, 154, -80, 0, 60],
    'turned-left': [14, 157.8, 90, 0, 60],
    'turned-right': [-14, 162.2, -90, 0, 60],
    'left-end': [45, 157.8, 90, 0, 60],
    'right-end': [-45, 162.2, -90, 0, 60],
    back: [2.2, 0, 180, 0, 60],
    'back-100': [2.2, 100, 180, 0, 60],
    'house-left': [2.2, 20, 65, 4, 60],
    'house-right': [2.2, 60, -65, 4, 60],
    'car-close': [2.2, 27, -35, -3, 60],
    ground: [2.2, 20, 8, -22, 60],
    // From the street over the seam, and back
    'seam-east': [92, 158.2, 90, 0, 60],
    'seam-west': [-92, 161.8, -90, 0, 60],
    'seam-east-down': [106, 158.2, 90, -14, 60],
    'seam-west-down': [-106, 161.8, -90, -14, 60],
    'seam-east-back': [128, 161.8, -90, 0, 60],
    'seam-west-back': [-128, 158.2, 90, 0, 60],
    // At the crossroads
    'c-40': [140, 158.2, 90, 0, 60],
    lights: [166, 158.2, 90, 0, 60],
    'lights-right': [166, 158.2, 40, 0, 60],
    'lights-left': [166, 158.2, 140, 0, 60],
    'lights-west': [-166, 161.8, -90, 0, 60],
    'c-middle': [178, 158.2, 60, 0, 60],
    'exit-ahead': [192, 158.2, 90, 0, 60],
    'exit-north': [181.8, 172, 0, 0, 60],
    'exit-south': [178.2, 148, 180, 0, 60],
    'exit-west': [-192, 161.8, -90, 0, 60],
    'far-north': [181.8, 212, 0, 0, 60],
    'back-ahead': [240, 158.2, -90, 0, 60],
    'back-west': [-240, 161.8, 90, 0, 60],
    'back-north': [181.8, 222, 180, 0, 60],
    pub: [184, 158.2, -52, 6, 60],
    shop: [174, 158.2, 48, 5, 60],
    corner: [-166, 161.8, -72, 3, 60],
    // From the crossroads down each road to its roundabout, and over the seams
    'to-round-north': [178.2, 172, 0, 0, 60],
    'to-round-south': [181.8, 148, 180, 0, 60],
    'seam-north': [178.2, 222, 0, 0, 60],
    'seam-south': [181.8, 98, 180, 0, 60],
    'seam-out': [242, 158.2, 90, 0, 60],
    'seam-out-west': [-242, 161.8, -90, 0, 60],
    'seam-north-down': [178.2, 226, 0, -14, 60],
    'seam-south-down': [181.8, 94, 180, -14, 60],
    'seam-out-down': [246, 158.2, 90, -14, 60],
    'seam-out-west-down': [-246, 161.8, -90, -14, 60],
    ...round('e', 320, 160, 90),
    ...round('n', 180, 300, 0),
    ...round('s', 180, 20, 180),
    ...round('w', -320, 160, -90),
    // One test centre for each side to come in on
    ...centre('cw', 460, 160, 90, [320, 160]),
    ...centre('cs', 320, 300, 0, [320, 160]),
    ...centre('cn', 320, 20, 180, [320, 160]),
    ...centre('ce', -460, 160, -90, [-320, 160]),
  }
  let grown = null
  for (const [name, eye] of Object.entries(eyes)) {
    if (
      only &&
      !only.split(',').some((n) => (n.endsWith('*') ? name.startsWith(n.slice(0, -1)) : n === name))
    )
      continue
    if ((eye[5] ?? null) !== grown) {
      grown = eye[5] ?? null
      await growTo(page, grown)
    }
    const count = await page.evaluate(async ([x, z, turn, up, fov]) => {
      const { gl, scene, camera } = window.state
      const a = (turn * Math.PI) / 180
      const b = (up * Math.PI) / 180
      camera.fov = fov
      camera.updateProjectionMatrix()
      camera.position.set(x, 1.2, z)
      camera.lookAt(x + Math.sin(a) * Math.cos(b), 1.2 + Math.sin(b), z + Math.cos(a) * Math.cos(b))
      camera.updateMatrixWorld()
      // Twice, as in the app: just after loading, a picture may not have reached the graphics card
      gl.render(scene, camera)
      await new Promise((done) => setTimeout(done, 300))
      gl.render(scene, camera)
      return `${gl.info.render.calls} calls, ${gl.info.render.triangles} triangles`
    }, eye)
    await page.screenshot({ path: join(mode, `${name}.jpg`), quality: 88, type: 'jpeg' })
    console.log(name.padEnd(13), count)
  }
  const memory = await page.evaluate(() => {
    const seen = new Set()
    let bytes = 0
    const add = (t) => {
      if (!t?.image || seen.has(t.source.uuid)) return
      seen.add(t.source.uuid)
      bytes += t.image.width * t.image.height * 4 * (t.generateMipmaps ? 1.33 : 1)
    }
    window.state.scene.traverse((o) => {
      for (const v of Object.values(o.material ?? {})) if (v?.isTexture) add(v)
    })
    add(window.state.scene.environment)
    return bytes
  })
  console.log(`${(memory / 1e6).toFixed(0)} MB of texture memory`)
}
