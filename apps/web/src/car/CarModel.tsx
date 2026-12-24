import type { PartId } from '@ds/contracts'
import { type ThreeEvent, useFrame, useLoader, useThree } from '@react-three/fiber'
import { type ComponentProps, type Ref, useEffect, useImperativeHandle, useMemo } from 'react'
import type { WebGLRenderer } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { Car, partOf } from './Car'

const CAR_URL = '/models/car.glb'
/** A finger that moved further than this was turning the car, not tapping it. */
const TAP_SLOP_PIXELS = 8

let textures: KTX2Loader | null = null
function textureLoader(renderer: WebGLRenderer) {
  textures ??= new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer)
  return textures
}

type Props = Omit<ComponentProps<'group'>, 'ref'> & {
  ref?: Ref<Car>
  highlight?: readonly PartId[]
  onPartTap?(id: PartId): void
}

const NOTHING: readonly PartId[] = []

/** Suspends while the car loads. The ref gives lessons the `Car` to act on. */
export function CarModel({ ref, highlight = NOTHING, onPartTap, ...group }: Props) {
  const renderer = useThree((state) => state.gl)
  const gltf = useLoader(GLTFLoader, CAR_URL, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.setKTX2Loader(textureLoader(renderer))
  })
  const car = useMemo(() => new Car(gltf.scene, gltf.animations), [gltf])

  useImperativeHandle(ref, () => car, [car])
  useEffect(() => () => car.dispose(), [car])
  useEffect(() => car.highlight(highlight), [car, highlight])
  useFrame((_, seconds) => car.update(seconds))

  function handleTap(event: ThreeEvent<MouseEvent>) {
    if (event.delta > TAP_SLOP_PIXELS) return
    const id = partOf(event.object)
    if (!id) return
    event.stopPropagation()
    onPartTap?.(id)
  }

  return (
    <group {...group}>
      <primitive object={car.scene} onClick={onPartTap && handleTap} />
    </group>
  )
}
