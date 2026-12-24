import type { PartId } from '@ds/contracts'
import { Environment, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Suspense, useRef, useState } from 'react'
import type { Car } from '../../car/Car'
import { CarModel } from '../../car/CarModel'

export default function Explore() {
  const car = useRef<Car>(null)
  const [picked, setPicked] = useState<PartId[]>([])

  return (
    <main className="relative h-dvh">
      <Canvas camera={{ position: [-3.2, 1.7, 3.6], fov: 45 }} dpr={[1, 2]}>
        <Suspense fallback={null}>
          <CarModel
            ref={car}
            highlight={picked}
            onPartTap={(id) => {
              car.current?.use(id)
              setPicked([id])
            }}
          />
        </Suspense>
        <Environment resolution={64}>
          <color attach="background" args={['#dfe6ea']} />
        </Environment>
        <directionalLight position={[3, 6, 4]} intensity={2} />
        <OrbitControls target={[0, 0.7, 0]} />
      </Canvas>
      <p className="absolute bottom-6 left-6 text-2xl font-semibold" data-testid="picked">
        {picked[0]}
      </p>
    </main>
  )
}
