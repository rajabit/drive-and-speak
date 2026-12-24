import { type PartId, partSpec } from '@ds/contracts'
import { type ThreeEvent, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useState } from 'react'
import { Vector2 } from 'three'
import { type Car, partOf } from '../../../car/Car'
import { CarModel } from '../../../car/CarModel'
import { MOUSE_PIXELS, pickPart } from '../../../car/pick'
import { LASTING_PARTS } from '../engine/run'
import { finishCar, ignoreWindowTaps } from './finishCar'
import { NumberPlate } from './NumberPlate'
import type { PanoramaUniforms } from './Panorama'
import { ShadowBelow } from './ShadowBelow'

/** How long a switch stays on after a tap. Sprung controls go back by themselves. */
const RELEASE_MS = 2200
const NONE: readonly PartId[] = []
const MIDDLE = new Vector2(0, 0)

type Props = {
  panorama: PanoramaUniforms
  inside: boolean
  /** In a headset the learner points with a ray instead of touching the screen. */
  inVr: boolean
  highlight: readonly PartId[]
  /** The control the learner just used. A new object for every tap. */
  used: { partId: PartId } | null
  /** Belt and ignition, when they are already on. */
  inUse: readonly PartId[]
  bonnetOpen: boolean
  plate: string | null
  wanted: readonly PartId[]
  onReady(car: Car): void
  /** Missing when a tap means nothing right now. */
  onPart?: ((id: PartId) => void) | undefined
}

/** The car around or in front of the learner, and what happens when they touch it. */
export function CarOnScene({
  panorama,
  inside,
  inVr,
  highlight,
  used,
  inUse,
  bonnetOpen,
  plate,
  wanted,
  onReady,
  onPart,
}: Props) {
  const [car, setCar] = useState<Car | null>(null)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)
  const size = useThree((state) => state.size)

  const receive = useCallback((loaded: Car | null) => {
    if (loaded) setCar(loaded)
  }, [])
  useEffect(() => {
    if (car) onReady(car)
  }, [car, onReady])

  useEffect(() => (car ? finishCar(car, panorama) : undefined), [car, panorama])
  useEffect(() => (car && inside ? ignoreWindowTaps(car) : undefined), [car, inside])

  useEffect(() => {
    if (!car) return
    for (const id of LASTING_PARTS) car.setOpen(id, inUse.includes(id))
    car.setOpen('bonnet', bonnetOpen)
  }, [car, inUse, bonnetOpen])

  useEffect(() => {
    if (!car || !used) return
    const { partId } = used
    car.use(partId)
    if (LASTING_PARTS.includes(partId) || partSpec(partId).springs) return
    let pressed = true
    const release = () => {
      if (!pressed) return
      pressed = false
      car.use(partId)
    }
    const timer = setTimeout(release, RELEASE_MS)
    return () => {
      clearTimeout(timer)
      release()
    }
  }, [car, used])

  useEffect(() => invalidate(), [invalidate, plate])

  // Without a pointer, the middle of the view is what the learner looks at.
  useEffect(() => {
    if (!car || !onPart) return
    const key = (event: KeyboardEvent) => {
      const onControl = event.target instanceof Element && event.target.closest('button, a')
      if (event.key !== 'Enter' || onControl) return
      const id = pickPart(car, camera, MIDDLE, size, MOUSE_PIXELS, wanted)
      if (id) onPart(id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [car, camera, size, wanted, onPart])

  // `CarModel` reads how far a finger moved, which a headset's ray cannot tell.
  function pointedAt(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation()
    const id = partOf(event.object)
    if (id) onPart?.(id)
  }

  return (
    <>
      <group onClick={inVr ? pointedAt : undefined}>
        <CarModel
          ref={receive}
          highlight={car ? highlight : NONE}
          wanted={wanted}
          {...(!inVr && onPart && { onPartTap: onPart })}
        />
      </group>
      {!inside && <ShadowBelow />}
      {car && plate && <NumberPlate car={car} text={plate} />}
    </>
  )
}
