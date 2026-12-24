import { ContactShadows, Environment, Lightformer } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { BackSide, CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

/** An overcast British sky: one broad soft light from above, long reflections along the sides. */
export const Daylight = memo(function Daylight() {
  return (
    <>
      <Environment resolution={256} environmentIntensity={0.9}>
        <color attach="background" args={['#8d979e']} />
        <Lightformer
          intensity={3.2}
          position={[0, 6, 0]}
          rotation-x={Math.PI / 2}
          scale={[9, 9, 1]}
        />
        <Lightformer
          intensity={1.6}
          position={[-7, 2.2, 0]}
          rotation-y={Math.PI / 2}
          scale={[14, 1.6, 1]}
        />
        <Lightformer
          intensity={1.6}
          position={[7, 2.2, 0]}
          rotation-y={-Math.PI / 2}
          scale={[14, 1.6, 1]}
        />
        <Lightformer
          intensity={1.2}
          position={[0, 2.5, 8]}
          rotation-y={Math.PI}
          scale={[10, 2, 1]}
        />
        <Lightformer
          color="#3a3f44"
          position={[0, -4, 0]}
          rotation-x={-Math.PI / 2}
          scale={[20, 20, 1]}
        />
      </Environment>
      <directionalLight position={[-3, 6, 4]} intensity={1.4} />
    </>
  )
})

/**
 * Baked once when the car appears, then it moves with the car, into AR as well.
 * It has to stay at height 0: drei blurs the shadow on a plane there.
 */
export const CarShadow = memo(function CarShadow() {
  return (
    <ContactShadows
      frames={1}
      scale={[4, 6.4]}
      far={1.1}
      blur={1.8}
      opacity={0.85}
      resolution={512}
    />
  )
})

const HORIZON = '#dfe6ea'

function canvasTexture(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = canvas.getContext('2d')
  if (pen) draw(pen)
  return new CanvasTexture(canvas)
}

function drawTarmac(pen: CanvasRenderingContext2D) {
  const { width, height } = pen.canvas
  pen.fillStyle = '#959b9f'
  pen.fillRect(0, 0, width, height)
  for (let i = 0; i < 9000; i++) {
    const shade = 120 + Math.random() * 70
    pen.fillStyle = `rgb(${shade} ${shade + 3} ${shade + 6} / 0.55)`
    const stone = 1 + Math.random() * 2.5
    pen.fillRect(Math.random() * width, Math.random() * height, stone, stone)
  }
}

function drawFade(pen: CanvasRenderingContext2D) {
  const half = pen.canvas.width / 2
  const fade = pen.createRadialGradient(half, half, half * 0.1, half, half, half)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.3, '#999')
  fade.addColorStop(0.55, '#333')
  fade.addColorStop(0.9, '#000')
  pen.fillStyle = fade
  pen.fillRect(0, 0, half * 2, half * 2)
}

function drawSky(pen: CanvasRenderingContext2D) {
  const { width, height } = pen.canvas
  const sky = pen.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#a9bac6')
  sky.addColorStop(0.5, HORIZON)
  sky.addColorStop(1, HORIZON)
  pen.fillStyle = sky
  pen.fillRect(0, 0, width, height)
}

/** Tarmac that fades into the sky. Hidden in AR, where the learner's own floor takes over. */
export const Surroundings = memo(function Surroundings() {
  const { tarmac, fade, sky } = useMemo(() => {
    const tarmac = canvasTexture(512, 512, drawTarmac)
    tarmac.wrapS = tarmac.wrapT = RepeatWrapping
    tarmac.repeat.set(24, 24)
    tarmac.anisotropy = 8
    const sky = canvasTexture(4, 256, drawSky)
    tarmac.colorSpace = sky.colorSpace = SRGBColorSpace
    return { tarmac, sky, fade: canvasTexture(256, 256, drawFade) }
  }, [])
  useEffect(
    () => () => {
      for (const texture of [tarmac, fade, sky]) texture.dispose()
    },
    [tarmac, fade, sky],
  )
  return (
    <>
      <mesh>
        <sphereGeometry args={[50, 24, 16]} />
        <meshBasicMaterial map={sky} side={BackSide} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.006} renderOrder={-1}>
        <circleGeometry args={[18, 48]} />
        <meshBasicMaterial
          map={tarmac}
          alphaMap={fade}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </>
  )
})
