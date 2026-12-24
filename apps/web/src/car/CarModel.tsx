import type { PartId } from '@ds/contracts'
import { type ThreeEvent, useFrame, useLoader, useThree } from '@react-three/fiber'
import { type ComponentProps, type Ref, useEffect, useImperativeHandle, useMemo } from 'react'
import type { WebGLRenderer } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { Car } from './Car'
import { FINGER_PIXELS, MOUSE_PIXELS, pickPart } from './pick'

const CAR_URL = '/models/car.glb'
/** A finger that moved further than this was turning the car, not tapping it. */
const TAP_SLOP_PIXELS = 8
/** After a pause in drawing, the first frame reports the whole pause as its length. */
const LONGEST_STEP = 0.1

let textures: KTX2Loader | null = null
function textureLoader(renderer: WebGLRenderer) {
  textures ??= new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer)
  return textures
}

type Props = Omit<ComponentProps<'group'>, 'ref'> & {
  ref?: Ref<Car>
  highlight?: readonly PartId[]
  /** The parts a question asks for. They win when a finger covers several small ones. */
  wanted?: readonly PartId[]
  onPartTap?(id: PartId): void
}

const NOTHING: readonly PartId[] = []

/** Suspends while the car loads. The ref gives lessons the `Car` to act on. */
export function CarModel({
  ref,
  highlight = NOTHING,
  wanted = NOTHING,
  onPartTap,
  ...group
}: Props) {
  const renderer = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const size = useThree((state) => state.size)
  const gltf = useLoader(GLTFLoader, CAR_URL, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.setKTX2Loader(textureLoader(renderer))
  })
  const car = useMemo(() => new Car(gltf.scene, gltf.animations), [gltf])

  useImperativeHandle(ref, () => car, [car])
  useEffect(() => () => car.dispose(), [car])
  useEffect(() => {
    car.outlined = renderer.getContextAttributes()?.stencil ?? false
    car.still = matchMedia('(prefers-reduced-motion: reduce)').matches
    car.onChange = () => invalidate()
    return () => {
      car.onChange = null
    }
  }, [car, renderer, invalidate])
  useEffect(() => car.highlight(highlight), [car, highlight])
  useFrame((_, seconds) => {
    car.update(Math.min(seconds, LONGEST_STEP))
    if (car.busy) invalidate()
  })

  function handleTap(event: ThreeEvent<MouseEvent>) {
    if (event.delta > TAP_SLOP_PIXELS) return
    // The car is solid: a tap never reaches what is behind it.
    event.stopPropagation()
    // Older iPhones do not say what made the click; a finger needs the larger target.
    const mouse = (event.nativeEvent as PointerEvent).pointerType === 'mouse'
    const id = pickPart(
      car,
      event.camera,
      event.pointer,
      size,
      mouse ? MOUSE_PIXELS : FINGER_PIXELS,
      wanted,
    )
    if (id) onPartTap?.(id)
  }

  return (
    <group {...group}>
      <primitive object={car.scene} onClick={onPartTap && handleTap} />
    </group>
  )
}
