import type { PartId } from '@ds/contracts'
import { type ComponentType, type RefObject, useEffect, useState } from 'react'
import type { Group } from 'three'
import type { Car } from '../car/Car'
import { isAndroidPhone } from './support'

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
  /** What the engine's licence wants on the screen. */
  credit?: { text: string; href: string }
}

/**
 * Tries the AR code on a computer: open /explore?emulate-ar while developing, then
 * drive the headset with `arEmulator()` in the console. A browser that has its own
 * `navigator.xr` uses that instead, unless a script deletes it before the page loads.
 */
const emulated = () => import.meta.env.DEV && new URLSearchParams(location.search).has('emulate-ar')

let search: Promise<ArEngine | null> | undefined

/**
 * On trial: iPhones have no WebXR, so /explore?iphone-ar gives them the same AR as Android phones
 * through the 8th Wall engine. Everywhere else `ArHelp` opens the car in Apple's viewer, where parts
 * say their names but there are no word cards. Whether the engine finds the floor well enough can only
 * be judged on a real iPhone. Its closed licence may be withdrawn, so Apple's viewer has to stay.
 */
const onTrial = () => new URLSearchParams(location.search).has('iphone-ar')

async function findArEngine(): Promise<ArEngine | null> {
  const supported =
    emulated() ||
    (isAndroidPhone(navigator.userAgent) &&
      (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)))
  if (!supported) {
    if (!onTrial()) return null
    const { createEighthWallEngine } = await import('./eighthWall')
    return createEighthWallEngine()
  }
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
