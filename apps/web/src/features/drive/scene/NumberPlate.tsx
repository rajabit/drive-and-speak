import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { Box3, CanvasTexture, SRGBColorSpace } from 'three'
import type { Car } from '../../../car/Car'

/** The legal size of a British plate, in metres. */
const WIDTH = 0.52
const HEIGHT = 0.111
/** Pixels per metre; enough to stay sharp when the learner leans in. */
const DETAIL = 2000
const FONT = `800 ${HEIGHT * DETAIL * 0.82}px "Hanken Grotesk Variable", sans-serif`

/** A yellow rear plate with a made-up registration, laid over the car's own. */
export function NumberPlate({ car, text }: { car: Car; text: string }) {
  const invalidate = useThree((state) => state.invalidate)
  const [fontReady, setFontReady] = useState(() => document.fonts.check(FONT, text))
  // Painted again when the font arrives
  const texture = useMemo(() => paintPlate(text), [text, fontReady])
  useEffect(() => {
    document.fonts.load(FONT, text).finally(() => {
      setFontReady(true)
      invalidate()
    })
  }, [text, invalidate])
  useEffect(() => () => texture.dispose(), [texture])

  const [x, y, z] = useMemo(() => {
    const boxes = car.partObjects('number-plate').map((object) => new Box3().setFromObject(object))
    const rear = boxes.sort((a, b) => a.min.z - b.min.z)[0]
    if (!rear) return [0, 0.6, -2.05]
    return [(rear.min.x + rear.max.x) / 2, (rear.min.y + rear.max.y) / 2, rear.min.z - 0.005]
  }, [car])

  return (
    <mesh position={[x, y, z]} rotation-y={Math.PI} raycast={() => null}>
      <planeGeometry args={[WIDTH, HEIGHT]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  )
}

function paintPlate(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * DETAIL
  canvas.height = HEIGHT * DETAIL
  const pen = canvas.getContext('2d')
  if (pen) {
    const { width, height } = canvas
    pen.fillStyle = '#f2c81e'
    pen.fillRect(0, 0, width, height)
    pen.strokeStyle = '#1a1a1a'
    pen.lineWidth = 6
    pen.strokeRect(8, 8, width - 16, height - 16)
    pen.fillStyle = '#111111'
    pen.font = FONT
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.fillText(text, width / 2, height * 0.54, width - 60)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
