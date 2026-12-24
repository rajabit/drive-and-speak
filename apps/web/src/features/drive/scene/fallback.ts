/** Plain sky over a road surface, for places whose picture is missing or still loading. */
export function paintFallback(width: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = width / 2
  const pen = canvas.getContext('2d')
  if (!pen) return canvas
  const { height } = canvas
  const paint = pen.createLinearGradient(0, 0, 0, height)
  paint.addColorStop(0, '#9fb4c2')
  paint.addColorStop(0.38, '#d3dde3')
  paint.addColorStop(0.495, '#e4eaed')
  paint.addColorStop(0.505, '#8d9397')
  paint.addColorStop(0.56, '#6d7377')
  paint.addColorStop(1, '#565b5f')
  pen.fillStyle = paint
  pen.fillRect(0, 0, canvas.width, height)
  return canvas
}
