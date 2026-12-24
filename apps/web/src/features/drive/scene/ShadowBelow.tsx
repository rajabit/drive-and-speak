import { useEffect, useMemo } from 'react'
import { CanvasTexture } from 'three'

/** A soft dark patch, so the car stands on the ground instead of floating over the picture. */
export function ShadowBelow() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const pen = canvas.getContext('2d')
    if (pen) {
      const fade = pen.createRadialGradient(64, 64, 26, 64, 64, 64)
      fade.addColorStop(0, 'rgb(0 0 0 / 0.75)')
      fade.addColorStop(1, 'rgb(0 0 0 / 0)')
      pen.fillStyle = fade
      pen.fillRect(0, 0, 128, 128)
    }
    return new CanvasTexture(canvas)
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.01} raycast={() => null}>
      <planeGeometry args={[2.7, 5]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}
