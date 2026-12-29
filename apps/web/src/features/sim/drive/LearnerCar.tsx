import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Group, PerspectiveCamera } from 'three'
import type { Car } from '../../../car/Car'
import { CarModel } from '../../../car/CarModel'
import { useSim } from '../store'
import { Driver } from './Driver'

type Props = {
  /** The mirrors show the road behind. Off, they only shine, and the street is drawn once. */
  mirrors: boolean
}

/** The car the learner sits in. Also places the camera, which is the learner's head. */
export function LearnerCar({ mirrors }: Props) {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)
  const [car, setCar] = useState<Car | null>(null)
  const place = useRef<Group>(null)
  const driver = useRef<Driver | null>(null)
  const receive = useCallback((loaded: Car | null) => setCar(loaded), [])

  useEffect(() => {
    if (!car || !place.current) return
    const draw = () => invalidate()
    const seat = new Driver(car, place.current, camera as PerspectiveCamera, gl, draw, mirrors)
    driver.current = seat
    // The picture may be at rest when the screen starts a new drive.
    const unsubscribe = useSim.subscribe(draw)
    draw()
    return () => {
      unsubscribe()
      driver.current = null
      seat.stop()
    }
  }, [car, camera, gl, invalidate, mirrors])

  useFrame(({ scene }, seconds) => driver.current?.update(scene, seconds))

  return (
    <group ref={place}>
      <CarModel ref={receive} />
    </group>
  )
}
