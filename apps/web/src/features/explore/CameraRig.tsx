import { PARTS, type PartId } from '@ds/contracts'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { Box3, MathUtils, type Object3D, type PerspectiveCamera, Vector3 } from 'three'
import { exitDistance } from '../../car/bounds'
import type { Car } from '../../car/Car'
import { fitDistance, type Inset, seatFov, sideOf } from './camera'

export type View = 'outside' | 'seat' | 'engine'
/** Where to look, and at which part. A new object means "go there again", even with the same values. */
export type Shot = { view: View; part?: PartId }

type Props = { car: Car; shot: Shot; inset: Inset; reducedMotion: boolean }

const { ACTION } = CameraControlsImpl
const OUTSIDE_FOV = 40
/** Keeps the camera, and its near plane, clear of the bodywork. */
const CLEARANCE = 0.45
/** Turning about a point this close is the same as looking round. */
const EYE_RADIUS = 0.01
/** A part nearer to the driver's eye than this is seen from the passenger's seat instead. */
const TOO_CLOSE = 0.45

/** The pause before a movement is not part of it; without this the first step jumps to the end. */
class PausingControls extends CameraControlsImpl {
  override update(seconds: number) {
    return super.update(Math.min(seconds, 1 / 20))
  }
}

const ENGINE_PARTS = (Object.keys(PARTS) as PartId[]).filter(
  (id) => PARTS[id].zone === 'engine-bay',
)

const direction = new Vector3()
const target = new Vector3()

/** Looks after the camera in the ordinary viewer: three viewpoints, their limits and the way between. */
export function CameraRig({ car, shot, inset, reducedMotion }: Props) {
  const controls = useRef<CameraControlsImpl>(null)
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const size = useThree((state) => state.size)
  const invalidate = useThree((state) => state.invalidate)
  /** False on the way to a viewpoint, when the camera may pass through the car. */
  const arrived = useRef(false)
  const fov = useRef(OUTSIDE_FOV)
  const latest = useRef({ inset, size, reducedMotion })
  latest.current = { inset, size, reducedMotion }

  const go = useCallback(
    (smooth: boolean) => {
      const rig = controls.current
      if (!rig) return
      const { inset, size } = latest.current
      const aspect = size.width / size.height
      const position = new Vector3()
      const at = new Vector3()

      rig.minAzimuthAngle = -Infinity
      rig.maxAzimuthAngle = Infinity
      rig.minDistance = EYE_RADIUS
      rig.maxDistance = Infinity
      rig.maxZoom = 1
      rig.mouseButtons.right = ACTION.NONE
      rig.mouseButtons.middle = ACTION.NONE
      rig.touches.three = ACTION.NONE

      if (shot.view === 'seat') {
        fov.current = seatFov(aspect)
        rig.azimuthRotateSpeed = rig.polarRotateSpeed = -0.4
        rig.minPolarAngle = MathUtils.degToRad(12)
        rig.maxPolarAngle = MathUtils.degToRad(145)
        rig.maxDistance = EYE_RADIUS
        rig.maxZoom = 3
        rig.mouseButtons.wheel = ACTION.ZOOM
        rig.touches.two = ACTION.TOUCH_ZOOM
        car.anchor('driver-eye', at)
        // Down a little: the controls matter more here than the sky.
        direction.set(0, -0.3, 1)
        const part = shot.part && nearest(car, shot.part, at)?.centre
        if (part) {
          if (part.distanceTo(at) < TOO_CLOSE)
            car.anchor('examiner-seat', at).setY(car.anchor('driver-eye', target).y)
          direction.subVectors(part, at)
        }
        position.copy(at).addScaledVector(direction.normalize(), -EYE_RADIUS)
      } else {
        fov.current = OUTSIDE_FOV
        rig.azimuthRotateSpeed = rig.polarRotateSpeed = 0.8
        rig.mouseButtons.wheel = ACTION.DOLLY
        rig.touches.two = ACTION.TOUCH_DOLLY
        const tan = Math.tan(MathUtils.degToRad(OUTSIDE_FOV / 2))
        const tanX = (tan * (size.width - inset.left - inset.right)) / size.height
        const tanY = (tan * (size.height - inset.top - inset.bottom)) / size.height
        let distance: number

        if (shot.view === 'engine') {
          const bay = new Box3()
          for (const id of ENGINE_PARTS)
            for (const node of car.partObjects(id)) bay.expandByObject(node)
          bay.getCenter(at)
          car.anchor('view-engine-bay', direction).sub(at).normalize()
          distance = Math.max(fitDistance(bay, at, direction, tanX, tanY) * 1.1, 1)
          // From the front only: the open bonnet and the windscreen are behind.
          rig.minAzimuthAngle = -MathUtils.degToRad(65)
          rig.maxAzimuthAngle = MathUtils.degToRad(65)
          rig.minPolarAngle = MathUtils.degToRad(25)
          rig.maxPolarAngle = MathUtils.degToRad(65)
          rig.minDistance = 0.8
          rig.maxDistance = distance * 1.4
        } else {
          rig.minPolarAngle = 0.1
          // Never lower than the point it turns about, which is above the ground.
          rig.maxPolarAngle = Math.PI / 2
          car.bounds.getCenter(at)
          const part = shot.part && nearest(car, shot.part, camera.position)
          if (part) sideOf(car.bounds, part.centre, direction)
          else car.anchor('view-exterior', direction).sub(at).normalize()
          const whole = fitDistance(car.bounds, at, direction, tanX, tanY) * 1.05
          rig.maxDistance = whole * 1.5
          distance = whole
          if (part) {
            car.bounds.clampPoint(part.centre, at)
            // Room for a door or the boot lid once it is open.
            const roomy = fitDistance(car.sweepOf(part.node), at, direction, tanX, tanY) * 1.1
            const close = exitDistance(car.bounds, at, direction) + 1.8
            distance = Math.min(whole, Math.max(close, roomy))
          }
        }
        position.copy(at).addScaledVector(direction, distance)
      }

      arrived.current = false
      rig.zoomTo(1, smooth)
      rig.setLookAt(position.x, position.y, position.z, at.x, at.y, at.z, smooth).then(() => {
        arrived.current = true
      })
      // The short way round.
      rig.normalizeRotations()
      if (!smooth) {
        camera.fov = fov.current
        camera.updateProjectionMatrix()
      }
      invalidate()
    },
    [car, shot, camera, invalidate],
  )

  const started = useRef(false)
  useLayoutEffect(() => {
    go(started.current && !latest.current.reducedMotion)
    started.current = true
  }, [go])

  // Turning the phone changes what fits, so the view starts again.
  const { width } = size
  const drawnWidth = useRef(width)
  useEffect(() => {
    if (drawnWidth.current === width) return
    drawnWidth.current = width
    go(false)
  }, [width, go])

  // The frame loop reads the new inset; it only has to wake up.
  useEffect(() => invalidate(), [inset, invalidate])

  // The picture moves aside for the word card; `shift` is how far, in pixels.
  const shift = useRef({ x: 0, y: 0 })
  useFrame((_, pause) => {
    const seconds = Math.min(pause, 1 / 20)
    const { inset, size, reducedMotion } = latest.current
    const rate = reducedMotion ? Infinity : 9
    const x = (inset.right - inset.left) / 2
    const y = (inset.bottom - inset.top) / 2
    const now = shift.current
    now.x = approach(now.x, x, rate, seconds, 0.5)
    now.y = approach(now.y, y, rate, seconds, 0.5)
    camera.fov = approach(camera.fov, fov.current, rate, seconds, 0.05)
    camera.setViewOffset(size.width, size.height, now.x, now.y, size.width, size.height)
    if (now.x !== x || now.y !== y || camera.fov !== fov.current) invalidate()
  })

  useFrame(() => {
    const rig = controls.current
    if (!rig || shot.view !== 'outside' || !arrived.current) return
    rig.getTarget(target)
    direction.subVectors(camera.position, target).normalize()
    rig.minDistance = exitDistance(car.bounds, target, direction) + CLEARANCE
    if (rig.distance < rig.minDistance) rig.dollyTo(rig.minDistance, false)
  })

  return (
    <CameraControls
      ref={controls}
      impl={PausingControls}
      smoothTime={reducedMotion ? 0.001 : 0.3}
      draggingSmoothTime={reducedMotion ? 0.001 : 0.08}
    />
  )
}

function approach(from: number, to: number, rate: number, seconds: number, close: number) {
  if (Math.abs(to - from) < close || rate === Infinity) return to
  return MathUtils.damp(from, to, rate, seconds)
}

const box = new Box3()
/** Of the four tyres or two mirrors, the one nearest to `eye`. */
function nearest(car: Car, id: PartId, eye: Vector3) {
  let best: { node: Object3D; centre: Vector3 } | null = null
  for (const node of car.partObjects(id)) {
    const centre = box.setFromObject(node).getCenter(new Vector3())
    if (!best || centre.distanceTo(eye) < best.centre.distanceTo(eye)) best = { node, centre }
  }
  return best
}
