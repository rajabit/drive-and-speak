import type { ComponentType } from 'react'
import type { ViewpointName } from './viewpoint'

export type ExaminerProps = {
  pose: 'standing' | 'seated'
  /** True while the examiner's voice is heard. */
  speaking: boolean
}

/**
 * Set this to the examiner character once it exists. It is drawn with its feet
 * (standing) or hips (seated) at the origin, facing +Z.
 */
const Examiner: ComponentType<ExaminerProps> | null = null as ComponentType<ExaminerProps> | null

type Props = ExaminerProps & {
  viewpoint: ViewpointName
  seat: readonly [number, number, number]
}

/** Where the examiner sits or stands, for each place the learner can be. */
export function ExaminerSlot({ pose, speaking, viewpoint, seat }: Props) {
  if (!Examiner) return null
  const { position, turn } = pose === 'seated' ? { position: seat, turn: 0 } : STANDING[viewpoint]
  return (
    <group name="examiner" position={[...position]} rotation-y={turn}>
      <Examiner pose={pose} speaking={speaking} />
    </group>
  )
}

type Spot = { position: readonly [number, number, number]; turn: number }

/** Beside the car, turned towards the learner and never in front of what is being asked about. */
const STANDING: Record<ViewpointName, Spot> = {
  driver: { position: [-2.2, 0, 0.6], turn: Math.PI / 2 },
  beside: { position: [-2.75, 0, -0.7], turn: Math.PI },
  behind: { position: [-0.75, 0, -4.4], turn: Math.PI },
  bonnet: { position: [-1.5, 0, 1.7], turn: Math.PI / 4 },
}
