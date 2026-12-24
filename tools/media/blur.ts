/**
 * Hides boxes in raw yuv420p frames. Boxes are fractions of the equirectangular
 * frame; x may run past 0 or 1, because the picture joins up behind the camera.
 */
export type Box = [x0: number, y0: number, x1: number, y1: number]

/** A box added by hand after the human check, in seconds of the finished clip. */
export type ManualBox = { from: number; to: number; box: Box }

/** Added around each box: detectors draw tight, and a chin or a digit must not show. */
const MARGIN = 0.25
/** Boxes are kept for this many frames either side, to cover frames the detector missed. */
export const HOLD_FRAMES = 6

export function boxesForFrame(
  detected: Box[][],
  manual: ManualBox[],
  frame: number,
  fps: number,
): Box[] {
  const found = detected.slice(Math.max(0, frame - HOLD_FRAMES), frame + HOLD_FRAMES + 1).flat()
  const grown = found.map(([x0, y0, x1, y1]): Box => {
    const dx = (x1 - x0) * MARGIN
    const dy = (y1 - y0) * MARGIN
    return [x0 - dx, y0 - dy, x1 + dx, y1 + dy]
  })
  const time = frame / fps
  return [...grown, ...manual.filter((m) => time >= m.from && time <= m.to).map((m) => m.box)]
}

/** Coarse mosaic: at most five blocks across the longer side, so nothing can be read back. */
function mosaic(plane: Uint8Array, width: number, height: number, [x0, y0, x1, y1]: Box) {
  const left = Math.floor(x0 * width)
  const right = Math.min(Math.ceil(x1 * width), left + width)
  const top = Math.max(0, Math.floor(y0 * height))
  const bottom = Math.min(height, Math.ceil(y1 * height))
  if (right <= left || bottom <= top) return
  const block = Math.max(4, Math.ceil(Math.max(right - left, bottom - top) / 5))
  const column = (x: number) => ((x % width) + width) % width

  for (let by = top; by < bottom; by += block) {
    const endY = Math.min(bottom, by + block)
    for (let bx = left; bx < right; bx += block) {
      const endX = Math.min(right, bx + block)
      let sum = 0
      for (let y = by; y < endY; y++)
        for (let x = bx; x < endX; x++) sum += plane[y * width + column(x)] as number
      const mean = Math.round(sum / ((endY - by) * (endX - bx)))
      for (let y = by; y < endY; y++)
        for (let x = bx; x < endX; x++) plane[y * width + column(x)] = mean
    }
  }
}

export function blurFrame(frame: Uint8Array, width: number, height: number, boxes: Box[]) {
  const luma = width * height
  const chroma = luma / 4
  for (const box of boxes) {
    mosaic(frame.subarray(0, luma), width, height, box)
    mosaic(frame.subarray(luma, luma + chroma), width / 2, height / 2, box)
    mosaic(frame.subarray(luma + chroma), width / 2, height / 2, box)
  }
}
