import type { PartId } from '@ds/contracts'
import { type ComponentType, type RefObject, useEffect, useState } from 'react'
import type { Group } from 'three'
import type { Car } from '../car/Car'

export type ArSceneProps = {
  car: Car
  /** Holds the car and its shadow. The engine moves, turns and resizes it, and puts it back afterwards. */
  place: RefObject<Group | null>
  onPartTap(id: PartId): void
}

/**
 * One way of showing the car in the learner's room. It reports through `useAr`,
 * so the page and its buttons stay the same for every engine.
 */
export type ArEngine = {
  /** Call straight from a tap: browsers only open the camera for one. Never rejects. */
  start(): Promise<void>
  stop(): void
  /** Lets the learner choose a new spot. */
  moveCar(): void
  /** Always mounted inside the canvas; draws nothing until AR starts. */
  Scene: ComponentType<ArSceneProps>
  /** Element shown on top of the camera picture. */
  overlay: HTMLElement
}

/** Tries the AR code on a computer: open /explore?emulate-ar while developing. */
const emulated = () => import.meta.env.DEV && new URLSearchParams(location.search).has('emulate-ar')

/** Headsets have WebXR too, but no way to show the word card over the camera picture. */
const isAndroidPhone = () =>
  /Android/.test(navigator.userAgent) && !/OculusBrowser|Quest| VR /.test(navigator.userAgent)

let search: Promise<ArEngine | null> | undefined

async function findArEngine(): Promise<ArEngine | null> {
  const supported =
    emulated() ||
    (isAndroidPhone() &&
      (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)))
  if (!supported) return null
  const { createWebXrEngine } = await import('./webxr')
  return createWebXrEngine({ emulate: emulated() })
}

/** The engine for this phone, or null where the car stays an ordinary 3D picture. */
export function useArEngine(): ArEngine | null {
  const [engine, setEngine] = useState<ArEngine | null>(null)
  useEffect(() => {
    let wanted = true
    search ??= findArEngine().catch(() => null)
    search.then((found) => wanted && setEngine(found))
    return () => {
      wanted = false
    }
  }, [])
  return engine
}
