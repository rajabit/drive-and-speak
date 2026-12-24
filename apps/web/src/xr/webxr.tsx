import { useFrame, useThree } from '@react-three/fiber'
import { createXRStore, useXR, useXRHitTest, XR } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import {
  type Camera,
  type Group,
  Matrix4,
  Path,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { pickPart } from '../car/pick'
import type { ArEngine, ArSceneProps } from './engine'
import { Finger } from './finger'
import { type Placement, placeCar } from './placement'
import { problemFrom, updateAr, useAr } from './state'

/** Short gaps in tracking are normal and not worth a message. */
const LOST_AFTER_SECONDS = 0.5
/** A drag across the whole screen turns the car this far. */
const TURN_PER_SCREEN = Math.PI * 1.2

/** AR in Chrome on Android phones. */
export function createWebXrEngine({ emulate }: { emulate: boolean }): ArEngine {
  // The emulator imitates a headset, which cannot show page elements over the camera.
  const store = createXRStore({
    emulate: emulate && { type: 'metaQuest3', primaryInputMode: 'controller' },
    domOverlay: emulate ? true : 'required',
    hitTest: 'required',
    // The library looks up controllers on another site by default. Phones have none; never ask.
    baseAssetPath: new URL('/xr/', location.origin).href,
    // Everything else belongs to headsets.
    controller: false,
    hand: false,
    gaze: false,
    screenInput: false,
    transientPointer: false,
    anchors: false,
    handTracking: false,
    layers: false,
    meshDetection: emulate,
    planeDetection: emulate,
    offerSession: false,
    enterGrantedSession: false,
  })
  const overlay = store.getState().domOverlayRoot as HTMLElement
  if (emulate) {
    // Its control panels fail with our version of three.js and would stop every frame.
    store.subscribe(({ emulator }) => {
      if (emulator?.devui) emulator.devui.render = () => {}
    })
    // Without panels, move the emulated headset from the console.
    Object.assign(window, { arEmulator: () => store.getState().emulator })
  }
  let leaving = false

  store.onSessionEnd(() => {
    updateAr({ phase: 'off', tracking: true, problem: leaving ? null : 'interrupted' })
    leaving = false
  })

  function Scene(props: ArSceneProps) {
    return (
      <XR store={store}>
        <Session {...props} />
      </XR>
    )
  }

  return {
    async start() {
      if (useAr.getState().phase !== 'off') return
      leaving = false
      updateAr({ phase: 'starting', tracking: true, problem: null })
      try {
        await store.enterAR()
        updateAr({ phase: 'searching' })
      } catch (error) {
        store.getState().session?.end()
        updateAr({ phase: 'off', problem: problemFrom(error) })
      }
    },
    stop() {
      leaving = true
      store.getState().session?.end()
    },
    moveCar() {
      updateAr({ phase: 'searching' })
    },
    Scene,
    overlay,
  }
}

function Session(props: ArSceneProps) {
  const session = useXR((state) => state.session)
  return session ? <Room {...props} session={session} /> : null
}

const matrix = new Matrix4()
const upright = new Vector3()
const rotation = new Quaternion()
const ray = new Vector3()
const point = new Vector2()

function Room({ car, place, onPartTap, session }: ArSceneProps & { session: XRSession }) {
  const xr = useThree((state) => state.gl.xr)
  const marker = useRef<Group>(null)
  const phase = useAr((state) => state.phase)
  const size = useAr((state) => state.size)

  const room = useMemo(
    () => ({
      spot: new Vector3(),
      viewer: new Vector3(),
      placement: { position: new Vector3(), turn: 0, scale: 1 } as Placement,
      /** How far the learner has turned the car since it was placed. */
      turned: 0,
      finger: new Finger(),
      source: null as XRInputSource | null,
      lostFor: 0,
    }),
    [],
  )

  const tapped = useRef(onPartTap)
  tapped.current = onPartTap

  useXRHitTest(
    phase === 'searching' || phase === 'found'
      ? (results, getWorldMatrix) => {
          // The car may have been placed since React last drew this.
          if (useAr.getState().phase === 'placed') return
          const [nearest] = results
          let found = false
          if (nearest && getWorldMatrix(matrix, nearest)) {
            upright.set(0, 1, 0).applyQuaternion(rotation.setFromRotationMatrix(matrix))
            // Floors and tables only: a car does not stand on a wall.
            if (upright.y > 0.8) {
              found = true
              room.spot.setFromMatrixPosition(matrix)
              room.viewer.setFromMatrixPosition(xr.getCamera().matrixWorld)
              placeCar(room.viewer, room.spot, car.bounds, size, room.placement)
              if (marker.current) apply(room.placement, marker.current, 0)
            }
          }
          updateAr({ phase: found ? 'found' : 'searching' })
        }
      : undefined,
    'viewer',
    'plane',
  )

  // A new size for a car that is already there keeps its spot.
  useEffect(() => {
    if (useAr.getState().phase !== 'placed') return
    placeCar(room.viewer, room.spot, car.bounds, size, room.placement)
  }, [size, car, room])

  useEffect(() => {
    const group = place.current
    if (!group) return
    group.visible = false
    return () => {
      group.visible = true
      group.position.set(0, 0, 0)
      group.rotation.y = 0
      group.scale.setScalar(1)
      group.updateMatrixWorld()
    }
  }, [place])

  useEffect(() => {
    const { finger } = room
    const start = (event: XRInputSourceEvent) => {
      // A second finger is not a second tap.
      if (room.source) return
      const at = screenPoint(event.frame, event.inputSource, xr)
      if (!at) return
      room.source = event.inputSource
      finger.press(at.x, at.y)
    }
    const end = (event: XRInputSourceEvent) => {
      if (event.inputSource !== room.source) return
      room.source = null
      const at = finger.lift()
      if (!at) return
      const { phase } = useAr.getState()
      if (phase === 'found') {
        room.turned = 0
        updateAr({ phase: 'placed' })
      } else if (phase === 'placed') {
        point.set((at.x / innerWidth) * 2 - 1, 1 - (at.y / innerHeight) * 2)
        const id = pickPart(car, eyeOf(xr), point, { width: innerWidth, height: innerHeight })
        if (id) tapped.current(id)
      }
    }
    session.addEventListener('selectstart', start)
    session.addEventListener('selectend', end)
    return () => {
      session.removeEventListener('selectstart', start)
      session.removeEventListener('selectend', end)
    }
  }, [session, xr, car, room])

  useFrame((_, seconds, frame: XRFrame | undefined) => {
    const space = xr.getReferenceSpace()
    if (!frame || !space) return

    const pose = frame.getViewerPose(space)
    room.lostFor = pose && !pose.emulatedPosition ? 0 : room.lostFor + seconds
    updateAr({ tracking: room.lostFor < LOST_AFTER_SECONDS })

    if (room.source) {
      const at = screenPoint(frame, room.source, xr)
      const sideways = at ? room.finger.move(at.x, at.y) : 0
      if (useAr.getState().phase === 'placed')
        room.turned += (sideways / innerWidth) * TURN_PER_SCREEN
    }

    const { phase } = useAr.getState()
    if (marker.current) marker.current.visible = phase === 'found'
    if (place.current) {
      place.current.visible = phase === 'placed'
      if (phase === 'placed') apply(room.placement, place.current, room.turned)
    }
  })

  return (
    <group ref={marker} visible={false}>
      <Footprint car={car} />
    </group>
  )
}

function apply({ position, turn, scale }: Placement, group: Group, turned: number) {
  group.position.copy(position)
  group.rotation.y = turn + turned
  group.scale.setScalar(scale)
}

type XrManager = {
  getCamera(): { cameras: Camera[] }
  getReferenceSpace(): XRReferenceSpace | null
}

/** The phone's camera. Headsets have two; the first will do. */
function eyeOf(xr: XrManager): Camera {
  const { cameras } = xr.getCamera()
  return cameras[0] as Camera
}

/** Where on the screen the finger is, in CSS pixels. */
function screenPoint(frame: XRFrame, source: XRInputSource, xr: XrManager) {
  const space = xr.getReferenceSpace()
  const pose = space && frame.getPose(source.targetRaySpace, space)
  if (!pose || !eyeOf(xr)) return null
  // Any point on the finger's ray lands on the same spot of the screen.
  ray.set(0, 0, -2).applyMatrix4(matrix.fromArray(pose.transform.matrix)).project(eyeOf(xr))
  return { x: ((ray.x + 1) / 2) * innerWidth, y: ((1 - ray.y) / 2) * innerHeight }
}

/** Outline of the ground the car will cover, with an arrow at the front. */
function Footprint({ car }: Pick<ArSceneProps, 'car'>) {
  const geometry = useMemo(() => {
    const { min, max } = car.bounds
    const line = 0.05
    const edge = (inset: number) =>
      [
        [min.x + inset, min.z + inset],
        [max.x - inset, min.z + inset],
        [max.x - inset, max.z - inset],
        [min.x + inset, max.z - inset],
      ].map(([x, z]) => new Vector2(x, z))
    const frame = new Shape(edge(0))
    frame.holes.push(new Path(edge(line)))
    const front = max.z - 0.25
    const arrow = new Shape([
      new Vector2(-0.35, front - 0.5),
      new Vector2(0, front),
      new Vector2(0.35, front - 0.5),
    ])
    return new ShapeGeometry([frame, arrow]).rotateX(Math.PI / 2)
  }, [car])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <>
      <mesh geometry={geometry} position-y={0.004}>
        <meshBasicMaterial color="#ffffff" side={2} toneMapped={false} />
      </mesh>
      <mesh geometry={geometry} scale={[1.02, 1, 1.01]}>
        <meshBasicMaterial color="#1f5fa8" side={2} toneMapped={false} />
      </mesh>
    </>
  )
}
