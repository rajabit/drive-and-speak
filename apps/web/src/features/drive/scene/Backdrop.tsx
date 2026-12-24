import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import type { Panorama } from './Panorama'
import { backdropMaterial } from './shaders'

/** The surroundings, and the light they throw on the car. */
export function Backdrop({ panorama }: { panorama: Panorama }) {
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  const material = useMemo(() => backdropMaterial(panorama.uniforms), [panorama])
  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    const relight = () => {
      scene.environment = panorama.light
      invalidate()
    }
    panorama.onChange = relight
    relight()
    return () => {
      panorama.onChange = null
      scene.environment = null
    }
  }, [panorama, scene, invalidate])

  useFrame((_, seconds) => {
    panorama.update(seconds)
    if (panorama.moving) invalidate()
  })

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1} raycast={() => null}>
      <boxGeometry args={[2, 2, 2]} />
    </mesh>
  )
}
