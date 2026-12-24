import type { Zone } from '@ds/contracts'

export type Point = [number, number, number]
export type View = { position: Point; target: Point; fov: number }

/** Looking around from a seat: the orbit centre sits just in front of the eyes. */
export const SEAT_REACH = 0.05

/**
 * Where the camera stands for a question.
 * `anchor` is the car's own viewpoint for the zone, `aim` the part that must be
 * on screen (left out when finding it is the question), `aspect` width / height.
 */
export function viewFor(zone: Zone, anchor: Point, aim: Point | null, aspect: number): View {
  // A tall screen is narrow: step back from the car, or widen the lens inside it.
  const narrow = Math.max(1, 1.1 / aspect)
  const [ax, ay, az] = anchor

  if (zone === 'interior') {
    const [x, y, z] = aim ?? [ax * 0.4, ay - 0.35, az + 0.8]
    const length = Math.hypot(x - ax, y - ay, z - az) || 1
    const step = SEAT_REACH / length
    return {
      position: anchor,
      target: [ax + (x - ax) * step, ay + (y - ay) * step, az + (z - az) * step],
      fov: Math.min(85, 60 * Math.sqrt(narrow)),
    }
  }

  const target: Point = zone === 'engine-bay' ? [0, 0.75, 1.35] : [0, 0.7, 0]
  let [x, y, z] = anchor
  if (zone === 'exterior' && aim) {
    // Walk round to the side of the car the part is on.
    if (Math.abs(aim[0]) > 0.3) x = Math.abs(x) * Math.sign(aim[0])
    if (aim[2] < -0.5) z = -Math.abs(z)
  }
  return {
    position: [
      target[0] + (x - target[0]) * narrow,
      target[1] + (y - target[1]) * narrow,
      target[2] + (z - target[2]) * narrow,
    ],
    target,
    fov: 45,
  }
}
