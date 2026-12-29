import { Canvas } from '@react-three/fiber'
import { Suspense } from 'react'
import { ACESFilmicToneMapping } from 'three'
import { Street } from '../world/Street'
import { LearnerCar } from './LearnerCar'

/** Mirrors draw the street a second time, which is too much for a phone; there the car drives itself. */
const onPhone = matchMedia('(pointer: coarse)').matches

/** The street seen from the driver's seat. Fills its parent; drawn only while something moves. */
export function SimCanvas({ label }: { label: string }) {
  return (
    <Canvas
      className="touch-none"
      role="img"
      aria-label={label}
      frameloop="demand"
      dpr={[1, 2]}
      gl={{
        powerPreference: 'high-performance',
        toneMapping: ACESFilmicToneMapping,
        toneMappingExposure: 1.6,
      }}
      camera={{ fov: 58, near: 0.1, far: 400 }}
    >
      <Suspense fallback={null}>
        <Street />
        <LearnerCar mirrors={!onPhone} />
      </Suspense>
    </Canvas>
  )
}
