import { type RefObject, useEffect, useLayoutEffect, useMemo } from 'react'
import { type Group, Path, Shape, ShapeGeometry, Vector2 } from 'three'
import type { ArSceneProps } from './engine'
import type { Placement } from './placement'

/** Short gaps in tracking are normal and not worth a message. */
export const LOST_AFTER_SECONDS = 0.5
/** A drag across the whole screen turns the car this far. */
export const TURN_PER_SCREEN = Math.PI * 1.2

export function stand({ position, turn, scale }: Placement, group: Group, turned: number) {
  group.position.copy(position)
  group.rotation.y = turn + turned
  group.scale.setScalar(scale)
}

/** Hides the car until it has a spot in the room, and puts it back for the ordinary viewer. */
export function usePutBack(place: RefObject<Group | null>) {
  // Before the ordinary viewer aims its camera, which it does as soon as it is drawn again.
  useLayoutEffect(() => {
    const group = place.current
    if (!group) return
    group.visible = false
    return () => {
      group.visible = true
      group.position.set(0, 0, 0)
      group.rotation.y = 0
      group.scale.setScalar(1)
      group.updateMatrixWorld()
    }
  }, [place])
}

/** Outline of the ground the car will cover, with an arrow at the front. */
export function Footprint({ car }: Pick<ArSceneProps, 'car'>) {
  const geometry = useMemo(() => {
    const { min, max } = car.bounds
    const line = 0.05
    const edge = (inset: number) =>
      [
        [min.x + inset, min.z + inset],
        [max.x - inset, min.z + inset],
        [max.x - inset, max.z - inset],
        [min.x + inset, max.z - inset],
      ].map(([x, z]) => new Vector2(x, z))
    const frame = new Shape(edge(0))
    frame.holes.push(new Path(edge(line)))
    const front = max.z - 0.25
    const arrow = new Shape([
      new Vector2(-0.35, front - 0.5),
      new Vector2(0, front),
      new Vector2(0.35, front - 0.5),
    ])
    return new ShapeGeometry([frame, arrow]).rotateX(Math.PI / 2)
  }, [car])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <>
      <mesh geometry={geometry} position-y={0.004}>
        <meshBasicMaterial color="#ffffff" side={2} toneMapped={false} />
      </mesh>
      <mesh geometry={geometry} scale={[1.02, 1, 1.01]}>
        <meshBasicMaterial color="#1f5fa8" side={2} toneMapped={false} />
      </mesh>
    </>
  )
}
