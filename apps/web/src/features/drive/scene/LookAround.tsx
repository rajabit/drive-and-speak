import { useFrame, useThree } from '@react-three/fiber'
import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { fieldOfView, type Viewpoint } from './viewpoint'

const MAX_PITCH = MathUtils.degToRad(85)
const KEY_STEP = MathUtils.degToRad(12)
const MAX_PINCH = 2.5
/** Share of the screen the scene moves up on phones, where the controls cover the bottom. */
const LIFT = 0.13

const KEYS: Record<string, [turn: number, tilt: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

export type LookHandle = {
  recentre(): void
  /** Turns the head towards a point in the scene, when the learner asked to be shown something. */
  turnTo(point: Vector3): void
}

type Props = {
  ref?: Ref<LookHandle>
  viewpoint: Viewpoint
  /** Turns the view with the phone. */
  gyroscope: boolean
}

/** Moves the head, never the body: drag, arrow keys, pinch or wheel to lean in, or the phone. */
export function LookAround({ ref, viewpoint, gyroscope }: Props) {
  const canvas = useThree((state) => state.gl.domElement)
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const invalidate = useThree((state) => state.invalidate)
  const look = useRef({ yaw: 0, pitch: 0, pinch: 1, aimYaw: 0, aimPitch: 0, aimPinch: 1 })
  /** `ahead` is the compass direction that counts as straight on. */
  const phone = useRef<{ now: Quaternion | null; ahead: number | null }>({ now: null, ahead: null })

  useImperativeHandle(
    ref,
    () => ({
      recentre() {
        look.current.aimYaw = MathUtils.degToRad(viewpoint.yaw)
        look.current.aimPitch = MathUtils.degToRad(viewpoint.pitch)
        look.current.aimPinch = 1
        phone.current.ahead = null
        invalidate()
      },
      turnTo(point) {
        const { x, y, z } = heading.subVectors(point, camera.position)
        const { current } = look
        // The shorter way round.
        const turn = Math.atan2(-x, z) - current.aimYaw
        current.aimYaw += Math.atan2(Math.sin(turn), Math.cos(turn))
        current.aimPitch = MathUtils.clamp(Math.atan2(y, Math.hypot(x, z)), -MAX_PITCH, MAX_PITCH)
        invalidate()
      },
    }),
    [viewpoint, camera, invalidate],
  )

  // A new viewpoint is a cut, not a flight: being moved by something else makes people feel sick.
  useEffect(() => {
    const yaw = MathUtils.degToRad(viewpoint.yaw)
    const pitch = MathUtils.degToRad(viewpoint.pitch)
    look.current = { yaw, pitch, pinch: 1, aimYaw: yaw, aimPitch: pitch, aimPinch: 1 }
    camera.position.set(...viewpoint.position)
    phone.current.ahead = null
    invalidate()
  }, [viewpoint, camera, invalidate])

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    const lift = size.width < 768 ? LIFT * size.height : 0
    camera.setViewOffset(size.width, size.height, 0, lift, size.width, size.height)
    invalidate()
  }, [camera, size, invalidate])

  useEffect(() => {
    const fingers = new Map<number, { x: number; y: number }>()
    const spread = () => {
      const [a, b] = [...fingers.values()]
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    }
    const zoomBy = (factor: number) => {
      look.current.aimPinch = MathUtils.clamp(look.current.aimPinch * factor, 1, MAX_PINCH)
      invalidate()
    }
    const turnBy = (yaw: number, pitch: number) => {
      const { current } = look
      current.aimYaw += yaw
      current.aimPitch = MathUtils.clamp(current.aimPitch + pitch, -MAX_PITCH, MAX_PITCH)
      invalidate()
    }
    const down = (event: PointerEvent) =>
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const move = (event: PointerEvent) => {
      const last = fingers.get(event.pointerId)
      if (!last) return
      const dx = event.clientX - last.x
      const dy = event.clientY - last.y
      const before = spread()
      last.x = event.clientX
      last.y = event.clientY
      if (fingers.size > 1) {
        if (before > 0) zoomBy(spread() / before)
        return
      }
      // The scene follows the finger exactly.
      const fov = camera instanceof PerspectiveCamera ? camera.fov : 60
      const perPixel = MathUtils.degToRad(fov) / canvas.clientHeight
      turnBy(-dx * perPixel, dy * perPixel)
    }
    const up = (event: PointerEvent) => fingers.delete(event.pointerId)
    const wheel = (event: WheelEvent) => zoomBy(Math.exp(-event.deltaY * 0.0015))
    const key = (event: KeyboardEvent) => {
      const step = KEYS[event.key]
      if (!step || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      turnBy(step[0] * KEY_STEP, step[1] * KEY_STEP)
    }
    canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    canvas.addEventListener('wheel', wheel, { passive: true })
    window.addEventListener('keydown', key)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
    }
  }, [canvas, camera, invalidate])

  useEffect(() => {
    if (!gyroscope) return
    const { current } = phone
    const turn = (event: DeviceOrientationEvent) => {
      if (event.alpha === null) return
      current.now = phoneDirection(event, current.now ?? new Quaternion())
      invalidate()
    }
    window.addEventListener('deviceorientation', turn)
    return () => {
      window.removeEventListener('deviceorientation', turn)
      current.now = current.ahead = null
    }
  }, [gyroscope, invalidate])

  useFrame((_, seconds) => {
    const { current } = look
    // The first frame after a rest reports the whole rest as its length, which would be a jump.
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(seconds, LONGEST_FRAME) * 18)
    const yaw = current.aimYaw - current.yaw
    const pitch = current.aimPitch - current.pitch
    const pinch = current.aimPinch - current.pinch
    current.yaw += yaw * ease
    current.pitch += pitch * ease
    current.pinch += pinch * ease
    if (Math.abs(yaw) + Math.abs(pitch) + Math.abs(pinch) > 0.0005) invalidate()

    const held = phone.current
    if (held.now) {
      heading.set(0, 0, -1).applyQuaternion(held.now)
      if (held.ahead === null && Math.hypot(heading.x, heading.z) > 0.2)
        held.ahead = Math.atan2(-heading.x, -heading.z)
      // Dragging still turns the learner, for someone who cannot turn round with the phone.
      turned.setFromAxisAngle(UP, Math.PI - current.yaw - (held.ahead ?? 0)).multiply(held.now)
      camera.quaternion.slerp(turned, 1 - Math.exp(-seconds * 25))
    } else {
      // The camera's own front is -Z and the car faces +Z.
      camera.quaternion.setFromEuler(facing.set(current.pitch, Math.PI - current.yaw, 0, 'YXZ'))
    }

    if (!(camera instanceof PerspectiveCamera)) return
    const wide = Math.tan(MathUtils.degToRad(fieldOfView(size.width / size.height)) / 2)
    const fov = MathUtils.radToDeg(2 * Math.atan(wide / (viewpoint.zoom * current.pinch)))
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  })

  return null
}

const UP = new Vector3(0, 1, 0)
const OUT_OF_SCREEN = new Vector3(0, 0, 1)
/** A phone lying on its back points its camera at the floor; the scene's camera looks along -Z. */
const UPRIGHT = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)
const LONGEST_FRAME = 0.05
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const heading = new Vector3()
const turned = new Quaternion()
const facing = new Euler()
const tilt = new Euler()
const screenTurn = new Quaternion()

function phoneDirection(event: DeviceOrientationEvent, target: Quaternion) {
  const { degToRad } = MathUtils
  const angle = window.screen.orientation?.angle ?? 0
  tilt.set(
    degToRad(event.beta ?? 0),
    degToRad(event.alpha ?? 0),
    -degToRad(event.gamma ?? 0),
    'YXZ',
  )
  return target
    .setFromEuler(tilt)
    .multiply(UPRIGHT)
    .multiply(screenTurn.setFromAxisAngle(OUT_OF_SCREEN, -degToRad(angle)))
}
