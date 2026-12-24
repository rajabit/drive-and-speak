import { useEffect, useMemo, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

/** Metres to canvas pixels: about as sharp as a headset can show at arm's length and beyond. */
const DETAIL = 900
const FONT = '"Hanken Grotesk Variable", "Estedad Variable", sans-serif'

export type SignText = { text: string; rtl?: boolean; size?: number; light?: boolean }
export type SignColours = { back: string; front: string }

// The same colours as tokens.css, which a painted sign cannot read.
export const GREEN: SignColours = { back: '#0b5d3b', front: '#ffffff' }
export const GREEN_YELLOW: SignColours = { back: '#0b5d3b', front: '#ffd23f' }
export const BLUE: SignColours = { back: '#1f5fa8', front: '#ffffff' }
export const RED: SignColours = { back: '#c8202f', front: '#ffffff' }
export const WHITE: SignColours = { back: '#ffffff', front: '#24282d' }

type Props = {
  lines: SignText[]
  colours: SignColours
  /** Metres. */
  width: number
  /** Metres; a sign grows when its text needs more. */
  minHeight?: number
  position?: [x: number, y: number, z: number]
  /** Which edge `position` marks. */
  anchor?: 'top' | 'bottom'
  onSelect?: (() => void) | undefined
}

/**
 * A road sign with text inside the 3D scene. It is painted on a canvas because
 * the browser then shapes and orders Persian text correctly.
 */
export function VrSign({
  lines,
  colours,
  width,
  minHeight = 0,
  position = [0, 0, 0],
  anchor = 'top',
  onSelect,
}: Props) {
  const [pointed, setPointed] = useState(false)
  const content = JSON.stringify([lines, colours, width, minHeight])
  // `content` holds everything painted
  const { texture, height } = useMemo(() => paintSign(lines, colours, width, minHeight), [content])
  useEffect(() => () => texture.dispose(), [texture])
  const [x, y, z] = position
  return (
    <mesh
      position={[x, anchor === 'top' ? y - height / 2 : y + height / 2, z]}
      scale={onSelect && pointed ? 1.05 : 1}
      onClick={(event) => {
        event.stopPropagation()
        onSelect?.()
      }}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
    >
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  )
}

function paintSign(lines: SignText[], colours: SignColours, width: number, minHeight: number) {
  const canvas = document.createElement('canvas')
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D
  const wide = Math.round(width * DETAIL)
  const padding = 0.028 * DETAIL
  const rows = lines.flatMap(({ text, rtl = false, size = 0.045, light = false }) => {
    const font = `${light ? 400 : 650} ${size * DETAIL}px ${FONT}`
    pen.font = font
    return wrap(pen, text, wide - padding * 2).map((row) => ({
      row,
      font,
      rtl,
      step: size * DETAIL * 1.35,
    }))
  })
  const textHeight = rows.reduce((sum, { step }) => sum + step, 0)
  const tall = Math.round(Math.max(textHeight + padding * 2, minHeight * DETAIL))
  canvas.width = wide
  canvas.height = tall

  pen.fillStyle = colours.back
  pen.beginPath()
  pen.roundRect(0, 0, wide, tall, 18)
  pen.fill()
  pen.strokeStyle = colours.front
  pen.lineWidth = 4
  pen.beginPath()
  pen.roundRect(9, 9, wide - 18, tall - 18, 11)
  pen.stroke()

  pen.fillStyle = colours.front
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  let y = (tall - textHeight) / 2
  for (const { row, font, rtl, step } of rows) {
    pen.font = font
    pen.direction = rtl ? 'rtl' : 'ltr'
    pen.fillText(row, wide / 2, y + step / 2)
    y += step
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return { texture, height: tall / DETAIL }
}

function wrap(pen: CanvasRenderingContext2D, text: string, limit: number): string[] {
  const rows: string[] = []
  let row = ''
  for (const word of text.split(' ')) {
    const longer = row ? `${row} ${word}` : word
    if (row && pen.measureText(longer).width > limit) {
      rows.push(row)
      row = word
    } else row = longer
  }
  return [...rows, row]
}
