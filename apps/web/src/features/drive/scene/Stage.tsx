import type { PartId, Scene } from '@ds/contracts'
import { Canvas } from '@react-three/fiber'
import { type Ref, Suspense, useCallback, useMemo, useState } from 'react'
import type { Car } from '../../../car/Car'
import type { HudModel } from '../hud/useHud'
import type { VrKit } from '../vr/useVr'
import { Backdrop } from './Backdrop'
import { CarOnScene } from './CarOnScene'
import { ExaminerSlot } from './ExaminerSlot'
import { LookAround, type LookHandle } from './LookAround'
import type { Panorama } from './Panorama'
import { type ViewpointName, viewpoint } from './viewpoint'

/** Used until the car has loaded; close to where every car's driver sits. */
const DRIVER_EYE = [-0.37, 1.2, -0.12] as const
const EXAMINER_SEAT = [0.37, 0.55, -0.1] as const

type Props = {
  look: Ref<LookHandle>
  panorama: Panorama
  /** A 360° video costs so much that everything else is drawn a little less sharply. */
  playsVideo: boolean
  view: ViewpointName
  gyroscope: boolean
  examiner: Scene['examiner']
  examinerSpeaks: boolean
  highlight: readonly PartId[]
  used: { partId: PartId } | null
  inUse: readonly PartId[]
  bonnetOpen: boolean
  plate: string | null
  onReady(): void
  onPart?: ((id: PartId) => void) | undefined
  vr: VrKit | null
  inVr: boolean
  hud: HudModel
}

/** The street, the car and the learner's eyes. */
export function Stage(props: Props) {
  const { look, panorama, playsVideo, view, gyroscope, examiner, vr, inVr, onReady } = props
  const [anchors, setAnchors] = useState({ eye: DRIVER_EYE, seat: EXAMINER_SEAT } as Anchors)
  const receiveCar = useCallback(
    (car: Car) => {
      car.scene.updateMatrixWorld()
      setAnchors({
        eye: car.anchor('driver-eye').toArray(),
        seat: car.anchor('examiner-seat').toArray(),
      })
      onReady()
    },
    [onReady],
  )
  const place = useMemo(() => viewpoint(view, anchors.eye), [view, anchors])

  const world = (
    <>
      <Backdrop panorama={panorama} />
      <directionalLight position={[2, 6, 3]} intensity={1.2} />
      <Suspense fallback={null}>
        <CarOnScene
          panorama={panorama.uniforms}
          inside={view === 'driver'}
          inVr={inVr}
          highlight={props.highlight}
          used={props.used}
          inUse={props.inUse}
          bonnetOpen={props.bonnetOpen}
          plate={props.plate}
          onReady={receiveCar}
          onPart={props.onPart}
        />
      </Suspense>
      {examiner !== 'absent' && (
        <ExaminerSlot
          pose={examiner}
          speaking={props.examinerSpeaks}
          viewpoint={view}
          seat={anchors.seat}
        />
      )}
      {!inVr && <LookAround ref={look} viewpoint={place} gyroscope={gyroscope} />}
    </>
  )

  return (
    <Canvas
      className="touch-none"
      frameloop="demand"
      dpr={[1, playsVideo ? 1.5 : 2]}
      gl={{ stencil: true, powerPreference: 'high-performance' }}
      camera={{ near: 0.05, far: 100, position: [...place.position] }}
    >
      {vr ? (
        <vr.World store={vr.store} viewpoint={place} hud={props.hud}>
          {world}
        </vr.World>
      ) : (
        world
      )}
    </Canvas>
  )
}

type Anchors = {
  eye: readonly [number, number, number]
  seat: readonly [number, number, number]
}
