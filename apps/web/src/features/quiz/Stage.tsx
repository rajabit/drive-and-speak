import { type AnchorId, type PartId, partSpec, type Zone } from '@ds/contracts'
import { Environment, OrbitControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { Component, type ReactNode, type RefObject, Suspense, useEffect, useState } from 'react'
import { Box3, NeutralToneMapping, type PerspectiveCamera, Vector3 } from 'three'
import type { Car } from '../../car/Car'
import { CarModel } from '../../car/CarModel'
import { type Point, viewFor } from './camera'
import { t } from './strings'

const ANCHORS: Record<Zone, AnchorId> = {
  exterior: 'view-exterior',
  interior: 'driver-eye',
  'engine-bay': 'view-engine-bay',
}
type Props = {
  car: RefObject<Car | null>
  /** Changing this puts the car back as new. */
  questionId: string
  part: PartId
  /** Turn towards the part. Off while finding it is the question. */
  aim: boolean
  highlight: readonly PartId[]
  /** The part to tap, to settle a tap that covers several. */
  wanted: readonly PartId[]
  onPartTap?(id: PartId): void
}

/** Stands the camera in the right place once the car has arrived. */
function Rig({ car, questionId, part, aim, highlight }: Props) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const { width, height } = useThree((state) => state.size)
  const invalidate = useThree((state) => state.invalidate)
  const [target, setTarget] = useState<Point>([0, 0.7, 0])
  const { zone } = partSpec(part)

  useEffect(() => {
    car.current?.reset()
    car.current?.highlight(highlight)
    if (zone === 'engine-bay') car.current?.setOpen('bonnet', true)
  }, [questionId])

  useEffect(() => {
    const model = car.current
    if (!model) return
    const anchor = model.anchor(ANCHORS[zone]).toArray() as Point
    const box = new Box3()
    // Left and right copies would average to the middle of the car: aim at the first.
    const [first] = model.partObjects(part)
    if (first) box.setFromObject(first)
    const middle = box.getCenter(new Vector3())
    // Of the exhaust, which runs along under the car, only the end shows: at the back, to one side.
    if (part === 'exhaust-pipe') middle.set(box.max.x, middle.y, box.min.z)
    const shown = aim && !box.isEmpty() ? (middle.toArray() as Point) : null
    const view = viewFor(zone, anchor, shown, width / height)
    camera.position.set(...view.position)
    camera.fov = view.fov
    camera.near = 0.05
    camera.lookAt(...view.target)
    camera.updateProjectionMatrix()
    setTarget(view.target)
    invalidate()
  }, [car, camera, part, zone, aim, width, height, invalidate])

  // A lamp is all light and no paint, so switching it on is how it gets picked out.
  useEffect(() => {
    for (const id of highlight) {
      const spec = partSpec(id)
      if (spec.action !== 'light') continue
      for (const light of spec.lights ?? [])
        car.current?.setLight(light, light.includes('indicator') ? 'blink' : 'on')
    }
    invalidate()
  }, [car, highlight, invalidate])

  const seated = zone === 'interior'
  return (
    <OrbitControls
      target={target}
      enablePan={false}
      enableZoom={!seated}
      rotateSpeed={seated ? -0.35 : 1}
      minDistance={seated ? 0 : 2}
      maxDistance={12}
      maxPolarAngle={seated ? Math.PI : Math.PI / 2}
    />
  )
}

class Failure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Arrived({ onReady }: { onReady(): void }) {
  useEffect(onReady, [onReady])
  return null
}

export default function Stage(props: Props) {
  const [ready, setReady] = useState(false)
  const [onReady] = useState(() => () => setReady(true))

  return (
    <Failure
      fallback={
        <p role="alert" className="m-auto p-6 text-center font-semibold">
          {t('carFailed')}
        </p>
      }
    >
      <Canvas
        dpr={[1, 2]}
        // The car asks for frames while something on it moves or flashes.
        frameloop="demand"
        // The stencil buffer draws the line round a highlighted part, as in the explorer.
        gl={{ stencil: true, toneMapping: NeutralToneMapping }}
        camera={{ position: [-3.2, 1.7, 3.6], fov: 45 }}
        role="img"
        aria-label={t('carLabel')}
      >
        <Suspense fallback={null}>
          <CarModel
            ref={props.car}
            highlight={props.highlight}
            wanted={props.wanted}
            onPartTap={props.onPartTap}
          />
          <Rig {...props} />
          <Arrived onReady={onReady} />
        </Suspense>
        <Environment resolution={64}>
          <color attach="background" args={['#dfe6ea']} />
        </Environment>
        <directionalLight position={[3, 6, 4]} intensity={2} />
      </Canvas>
      {!ready && (
        <output className="pointer-events-none absolute inset-0 grid place-items-center font-semibold">
          {t('carLoading')}
        </output>
      )}
    </Failure>
  )
}
