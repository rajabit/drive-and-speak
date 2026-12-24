import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Countdown } from './countdown'

const watchVisibility = (changed: () => void) => {
  document.addEventListener('visibilitychange', changed)
  return () => document.removeEventListener('visibilitychange', changed)
}
export const usePageHidden = () => useSyncExternalStore(watchVisibility, () => document.hidden)

/** Calls `onDone` once `ms` have passed, not counting time spent paused. `null` turns it off. */
export function useCountdown(ms: number | null, paused: boolean, onDone: () => void) {
  const latest = useRef(onDone)
  useEffect(() => {
    latest.current = onDone
  })
  const [countdown, setCountdown] = useState<Countdown | null>(null)
  useEffect(() => {
    if (ms === null) return
    const next = new Countdown(ms, () => latest.current())
    setCountdown(next)
    return () => {
      next.hold()
      setCountdown(null)
    }
  }, [ms])
  useEffect(() => {
    if (paused) countdown?.hold()
    else countdown?.run()
  }, [countdown, paused])
}

type AskingOrientation = { requestPermission?(): Promise<PermissionState> }

/** Call from a tap: iPhones only ask then. Resolves to whether the phone really reports its turns. */
export async function startGyroscope(): Promise<boolean> {
  if (!('DeviceOrientationEvent' in window)) return false
  const asking = DeviceOrientationEvent as unknown as AskingOrientation
  if (asking.requestPermission) {
    const answer = await asking.requestPermission().catch(() => 'denied')
    if (answer !== 'granted') return false
  }
  return new Promise((resolve) => {
    const finish = (works: boolean) => {
      clearTimeout(timer)
      window.removeEventListener('deviceorientation', listen)
      resolve(works)
    }
    const listen = (event: DeviceOrientationEvent) => event.alpha !== null && finish(true)
    const timer = setTimeout(() => finish(false), 1000)
    window.addEventListener('deviceorientation', listen)
  })
}
