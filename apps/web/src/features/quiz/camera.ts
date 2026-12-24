import type { Zone } from '@ds/contracts'

export type Point = [number, number, number]
export type View = { position: Point; target: Point; fov: number }

/** Looking around from a seat: the orbit centre sits just in front of the eyes. */
export const SEAT_REACH = 0.05
const MIN_VIEWING = 0.7
/** How much of the usual distance to keep when showing one part. */
const AIM_REACH = { exterior: 0.75, 'engine-bay': 0.75 }
const AIM_PULL = { exterior: 0.5, 'engine-bay': 1 }
/** Height in metres below which the bumpers hide a part from someone standing. */
const UNDER_THE_CAR = 0.25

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
    const towards = [(x - ax) / length, (y - ay) / length, (z - az) / length] as const
    // A part at the learner's shoulder would fill the screen: lean away from it first.
    const lean = Math.max(0, MIN_VIEWING - length)
    const eye: Point = [ax - towards[0] * lean, ay - towards[1] * lean, az - towards[2] * lean]
    return {
      position: eye,
      target: [
        eye[0] + towards[0] * SEAT_REACH,
        eye[1] + towards[1] * SEAT_REACH,
        eye[2] + towards[2] * SEAT_REACH,
      ],
      fov: Math.min(85, 60 * Math.sqrt(narrow)),
    }
  }

  const centre: Point = zone === 'engine-bay' ? [0, 0.75, 1.35] : [0, 0.7, 0]
  let [x, y, z] = anchor
  if (zone === 'exterior' && aim) {
    // Walk round to the side of the car the part is on.
    if (Math.abs(aim[0]) > 0.3) x = Math.abs(x) * Math.sign(aim[0])
    if (aim[2] < -0.5) z = -Math.abs(z)
    // Crouch for a part that is tucked under the car.
    if (aim[1] < UNDER_THE_CAR) y = centre[1]
  }
  // To show a part, look straight at it from closer up, so a small one can be seen and tapped.
  // Not all the way: the part should be near the middle with the rest of the car around it.
  const target = (
    aim ? centre.map((v, i) => v + ((aim[i] as number) - v) * AIM_PULL[zone]) : centre
  ) as Point
  const reach = narrow * (aim ? AIM_REACH[zone] : 1)
  return {
    position: [
      target[0] + (x - centre[0]) * reach,
      target[1] + (y - centre[1]) * reach,
      target[2] + (z - centre[2]) * reach,
    ],
    target,
    fov: 45,
  }
}
