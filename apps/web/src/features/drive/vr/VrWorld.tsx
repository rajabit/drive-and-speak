import { useFrame, useThree } from '@react-three/fiber'
import { useXR, XR, XROrigin } from '@react-three/xr'
import { type ReactNode, useEffect, useRef } from 'react'
import { Euler, type Group, MathUtils, Quaternion, Vector3 } from 'three'
import type { HudModel } from '../hud/useHud'
import type { Viewpoint } from '../scene/viewpoint'
import type { VrStore } from './store'
import { VrHud } from './VrHud'

type Props = { store: VrStore; viewpoint: Viewpoint; hud: HudModel; children: ReactNode }

export function VrWorld({ store, viewpoint, hud, children }: Props) {
  return (
    <XR store={store}>
      <Head viewpoint={viewpoint} />
      {children}
      <SignsInside viewpoint={viewpoint} hud={hud} />
    </XR>
  )
}

function SignsInside(props: { viewpoint: Viewpoint; hud: HudModel }) {
  const session = useXR((state) => state.session)
  return session ? <VrHud {...props} onLeave={() => session.end()} /> : null
}

/** The first frames of a session can still report the head on the floor. */
const LOWEST_HEAD = 0.3
const head = new Vector3()
const headTurn = new Quaternion()
const size = new Vector3()
const angles = new Euler()
const UP = new Vector3(0, 1, 0)

/**
 * Puts the learner's real head at the viewpoint, whatever their height and
 * whichever way they face, then leaves it alone: only they move their view.
 */
function Head({ viewpoint }: { viewpoint: Viewpoint }) {
  const origin = useRef<Group>(null)
  const settled = useRef(false)
  const xr = useThree((state) => state.gl.xr)
  const session = useXR((state) => state.session)
  const space = useXR((state) => state.originReferenceSpace)

  // A new place or session settles again
  useEffect(() => {
    settled.current = false
  }, [viewpoint, session])
  useEffect(() => {
    // The headset's own "recentre" button.
    const again = () => {
      settled.current = false
    }
    space?.addEventListener('reset', again)
    return () => space?.removeEventListener('reset', again)
  }, [space])

  useFrame(() => {
    if (settled.current || !xr.isPresenting || !origin.current) return
    xr.getCamera().matrix.decompose(head, headTurn, size)
    if (head.y < LOWEST_HEAD) return
    settled.current = true
    const facing = angles.setFromQuaternion(headTurn, 'YXZ').y
    const turn = Math.PI - MathUtils.degToRad(viewpoint.yaw) - facing
    origin.current.rotation.y = turn
    origin.current.position.set(...viewpoint.position).sub(head.applyAxisAngle(UP, turn))
  }, -900)

  return <XROrigin ref={origin} />
}
