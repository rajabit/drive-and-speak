import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { type Group, type PerspectiveCamera, Vector2, Vector3 } from 'three'
import { pickPart } from '../car/pick'
import type { ArEngine, ArSceneProps } from './engine'
import { Finger } from './finger'
import { Footprint, LOST_AFTER_SECONDS, stand, TURN_PER_SCREEN, usePutBack } from './inRoom'
import { type Placement, placeCar } from './placement'
import { type ArProblem, problemFrom, updateAr, useAr } from './state'
import { surfaceHeight } from './surface'

/** Metres above the floor. The engine takes all other lengths from it, so the car's real size depends on it. */
const PHONE_HEIGHT = 1.4
/** Further away than this, a small movement of the phone would throw the car across the room. */
const REACH_METRES = 8
/** Where to look for a table: around the middle of the screen, from 0 to 1. */
const LOOK_AT = [0.4, 0.5, 0.6].flatMap((x) => [0.4, 0.5, 0.6].map((y) => [x, y] as const))

type Point = { x: number; y: number; z: number }
/** Where the phone is, for one camera picture. */
type Reality = {
  position: Point
  rotation: Point & { w: number }
  intrinsics: number[]
  trackingStatus: 'LIMITED' | 'NORMAL'
}
type PipelineModule = {
  name: string
  onCameraStatusChange?(change: { status: string; reason?: string }): void
  onUpdate?(update: { processCpuResult: { reality?: Reality } }): void
  onRender?(): void
  onException?(error: unknown): void
}
/** The part of the 8th Wall engine used here. The package has no types. */
type Xr8 = {
  loadChunk(name: 'slam'): Promise<void>
  addCameraPipelineModules(modules: PipelineModule[]): void
  clearCameraPipelineModules(): void
  run(options: { canvas: HTMLCanvasElement }): void
  stop(): void
  GlTextureRenderer: { pipelineModule(): PipelineModule }
  XrController: {
    configure(options: { scale: 'responsive' }): void
    updateCameraProjectionMatrix(options: {
      cam: {
        pixelRectWidth: number
        pixelRectHeight: number
        nearClipPlane: number
        farClipPlane: number
      }
      origin: Point
      facing: Point & { w: number }
    }): void
    pipelineModule(): PipelineModule
    hitTest(x: number, y: number, types: ['FEATURE_POINT']): { position: Point }[]
  }
}

let loading: Promise<Xr8> | undefined

/** Several megabytes, so only for a learner who starts AR. */
function loadXr8(): Promise<Xr8> {
  loading ??= new Promise<Xr8>((resolve, reject) => {
    const found = () => (window as unknown as { XR8: Xr8 }).XR8
    window.addEventListener('xrloaded', () => resolve(found()), { once: true })
    const script = document.createElement('script')
    script.src = '/8thwall/xr.js'
    script.onerror = () => reject(new Error('The AR engine did not load'))
    document.head.append(script)
  }).then(async (xr8) => {
    await xr8.loadChunk('slam')
    return xr8
  })
  loading.catch(() => {
    loading = undefined
  })
  return loading
}

type AsksFirst = { requestPermission?(): Promise<PermissionState> }

/** Safari asks only straight from a tap, so this comes before anything that takes time. */
async function allowMotion() {
  const sensors = [window.DeviceMotionEvent, window.DeviceOrientationEvent] as AsksFirst[]
  const answers = await Promise.all(sensors.map((sensor) => sensor?.requestPermission?.()))
  if (answers.includes('denied')) throw new DOMException('No motion sensors', 'NotAllowedError')
}

type Stage = { canvas: HTMLCanvasElement; camera: PerspectiveCamera; draw(): void }

/**
 * AR in Safari on iPhones and iPads, which have no WebXR. The engine finds the phone's place in the room
 * from the camera picture and the motion sensors. It draws the picture on a canvas of its own,
 * behind the car's.
 */
export function createEighthWallEngine(): ArEngine {
  let xr8: Xr8 | null = null
  let stage: Stage | null = null
  let lastTracked = 0
  let hasTracked = false
  /** Of the surface in the middle of the screen. */
  let height = 0

  const picture = document.createElement('canvas')
  picture.setAttribute('aria-hidden', 'true')
  picture.className = 'absolute inset-0 size-full'
  const overlay = document.createElement('div')
  overlay.id = 'ar-overlay'
  overlay.className = 'fixed inset-0 z-40 touch-none select-none'

  function finish(problem: ArProblem | null) {
    if (useAr.getState().phase === 'off') return
    updateAr({ phase: 'off', tracking: true, problem })
    xr8?.stop()
    xr8?.clearCameraPipelineModules()
    picture.remove()
    overlay.remove()
    if (stage) stage.canvas.style.position = ''
  }

  const follow: PipelineModule = {
    name: 'drive-and-speak',
    onCameraStatusChange({ status, reason }) {
      if (status === 'failed') finish(reason === 'DENY_CAMERA' ? 'refused' : 'failed')
    },
    onUpdate({ processCpuResult: { reality } }) {
      if (!reality || !stage) return
      const { camera, canvas } = stage
      camera.position.copy(reality.position as Vector3)
      const { x, y, z, w } = reality.rotation
      camera.quaternion.set(x, y, z, w)
      camera.projectionMatrix.fromArray(reality.intrinsics)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      camera.updateMatrixWorld()
      if (picture.width !== canvas.width || picture.height !== canvas.height) fit(canvas)

      const now = performance.now()
      if (reality.trackingStatus === 'NORMAL') {
        lastTracked = now
        hasTracked = true
      }
      // Until it has found its place for the first time, it is still looking for the floor.
      updateAr({ tracking: !hasTracked || now - lastTracked < LOST_AFTER_SECONDS * 1000 })
      if (useAr.getState().phase === 'starting') updateAr({ phase: 'searching' })
    },
    // Together with the camera picture: a car drawn a moment later would swim about.
    onRender: () => stage?.draw(),
    onException(error) {
      console.error(error)
      const refused = (error as { type?: string } | null)?.type === 'permission'
      finish(refused ? 'refused' : 'failed')
    },
  }

  function fit(canvas: HTMLCanvasElement) {
    picture.width = canvas.width
    picture.height = canvas.height
  }

  /** The floor or table in the middle of the screen, or null. The engine puts the floor at height 0. */
  function aim(camera: PerspectiveCamera, into: Vector3): boolean {
    if (!xr8 || !hasTracked || !useAr.getState().tracking) return false
    const { hitTest } = xr8.XrController
    const heights =
      useAr.getState().size === 'table'
        ? LOOK_AT.flatMap(([x, y]) =>
            hitTest(x, y, ['FEATURE_POINT']).map(({ position }) => position.y),
          )
        : []
    // Smoothed, or the outline would tremble.
    height += (surfaceHeight(heights, camera.position.y) - height) * 0.15
    into.set(0, 0, 0.5).unproject(camera).sub(camera.position).normalize()
    const distance = (height - camera.position.y) / into.y
    if (into.y >= 0 || distance <= 0 || distance > REACH_METRES) return false
    into.multiplyScalar(distance).add(camera.position)
    return true
  }

  function Scene(props: ArSceneProps) {
    const gl = useThree((state) => state.gl)
    const camera = useThree((state) => state.camera) as PerspectiveCamera
    const advance = useThree((state) => state.advance)
    const on = useAr((state) => state.phase !== 'off' && state.phase !== 'starting')
    useEffect(() => {
      stage = { canvas: gl.domElement, camera, draw: () => advance(performance.now()) }
      return () => {
        // Leaving the page has to switch the camera off.
        finish(null)
        stage = null
      }
    }, [gl, camera, advance])
    return on ? <Room {...props} aim={aim} overlay={overlay} /> : null
  }

  return {
    async start() {
      if (useAr.getState().phase !== 'off') return
      updateAr({ phase: 'starting', tracking: true, problem: null })
      try {
        await allowMotion()
        xr8 = await loadXr8()
        // The learner may have left the page meanwhile.
        if (!stage || useAr.getState().phase !== 'starting') return
        hasTracked = false
        height = 0
        const { canvas, camera } = stage
        fit(canvas)
        canvas.before(picture)
        canvas.style.position = 'relative'
        document.body.append(overlay)
        // 'absolute' would measure real metres, but only once the learner has pushed the phone forward and
        // back. Many never find the floor that way; this finds it at once.
        xr8.XrController.configure({ scale: 'responsive' })
        xr8.XrController.updateCameraProjectionMatrix({
          cam: {
            // Without its size the engine reports a lens of NaN, and the car is nowhere.
            pixelRectWidth: picture.width,
            pixelRectHeight: picture.height,
            nearClipPlane: camera.near,
            farClipPlane: camera.far,
          },
          origin: { x: 0, y: PHONE_HEIGHT, z: 0 },
          facing: { w: 1, x: 0, y: 0, z: 0 },
        })
        xr8.addCameraPipelineModules([
          xr8.GlTextureRenderer.pipelineModule(),
          xr8.XrController.pipelineModule(),
          follow,
        ])
        xr8.run({ canvas: picture })
      } catch (error) {
        console.error(error)
        finish(problemFrom(error))
      }
    },
    stop: () => finish(null),
    moveCar: () => updateAr({ phase: 'searching' }),
    Scene,
    overlay,
    credit: {
      text: 'AR: XR Engine © 2026 Niantic Spatial, Inc. All rights reserved. Used under the XR Engine License Agreement, without warranties.',
      href: 'https://github.com/8thwall/engine/blob/main/LICENSE',
    },
  }
}

const point = new Vector2()

type RoomProps = ArSceneProps & {
  aim(camera: PerspectiveCamera, into: Vector3): boolean
  overlay: HTMLElement
}

function Room({ car, place, onPartTap, aim, overlay }: RoomProps) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const marker = useRef<Group>(null)
  const size = useAr((state) => state.size)

  const room = useMemo(
    () => ({
      spot: new Vector3(),
      viewer: new Vector3(),
      placement: { position: new Vector3(), turn: 0, scale: 1 } as Placement,
      /** How far the learner has turned the car since it was placed. */
      turned: 0,
    }),
    [],
  )

  const tapped = useRef(onPartTap)
  tapped.current = onPartTap

  // A new size for a car that is already there keeps its spot.
  useEffect(() => {
    if (useAr.getState().phase !== 'placed') return
    placeCar(room.viewer, room.spot, car.bounds, size, room.placement)
  }, [size, car, room])

  usePutBack(place)

  useEffect(() => {
    const finger = new Finger()
    let pointer: number | null = null
    const press = (event: PointerEvent) => {
      // A second finger is not a second tap, and a button is not the car behind it.
      if (pointer !== null || (event.target as Element).closest('[data-solid]')) return
      pointer = event.pointerId
      finger.press(event.clientX, event.clientY)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      const sideways = finger.move(event.clientX, event.clientY)
      if (useAr.getState().phase === 'placed')
        room.turned += (sideways / innerWidth) * TURN_PER_SCREEN
    }
    const lift = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      pointer = null
      const at = finger.lift()
      if (!at || event.type === 'pointercancel') return
      const { phase } = useAr.getState()
      if (phase === 'found') {
        room.turned = 0
        updateAr({ phase: 'placed' })
      } else if (phase === 'placed') {
        point.set((at.x / innerWidth) * 2 - 1, 1 - (at.y / innerHeight) * 2)
        const id = pickPart(car, camera, point, { width: innerWidth, height: innerHeight })
        if (id) tapped.current(id)
      }
    }
    overlay.addEventListener('pointerdown', press)
    // On the window, so that a drag may end over a button.
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', lift)
    window.addEventListener('pointercancel', lift)
    return () => {
      overlay.removeEventListener('pointerdown', press)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', lift)
      window.removeEventListener('pointercancel', lift)
    }
  }, [car, camera, overlay, room])

  useFrame(() => {
    if (useAr.getState().phase !== 'placed') {
      const found = aim(camera, room.spot)
      if (found) {
        room.viewer.copy(camera.position)
        placeCar(room.viewer, room.spot, car.bounds, size, room.placement)
        if (marker.current) stand(room.placement, marker.current, 0)
      }
      updateAr({ phase: found ? 'found' : 'searching' })
    }
    const { phase } = useAr.getState()
    if (marker.current) marker.current.visible = phase === 'found'
    if (place.current) {
      place.current.visible = phase === 'placed'
      if (phase === 'placed') stand(room.placement, place.current, room.turned)
    }
  })

  return (
    <group ref={marker} visible={false}>
      <Footprint car={car} />
    </group>
  )
}
