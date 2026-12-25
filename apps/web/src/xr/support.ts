import { useEffect, useState } from 'react'

/**
 * Whether this device can show the car in the learner's room, and if not, what would help:
 * another browser, Google's AR service, or another device.
 */
export type ArSupport = 'ready' | 'use-chrome' | 'no-ar-service' | 'iphone' | 'needs-phone'

/** Headsets have WebXR too, but no way to show the word card over the camera picture. */
export const isAndroidPhone = (agent: string) =>
  /Android/.test(agent) && !/OculusBrowser|Quest| VR /.test(agent)

export function arSupportOf(agent: string, supported: boolean): ArSupport {
  if (isAndroidPhone(agent)) {
    if (supported) return 'ready'
    const isChrome =
      /Chrome\//.test(agent) && !/SamsungBrowser|OPR\/|EdgA\/|Firefox|; wv\)/.test(agent)
    return isChrome ? 'no-ar-service' : 'use-chrome'
  }
  return /iPhone|iPad/.test(agent) ? 'iphone' : 'needs-phone'
}

const can = async (mode: XRSessionMode) =>
  (await navigator.xr?.isSessionSupported(mode).catch(() => false)) ?? false

/** Null until the browser has answered. */
export function useArSupport(): ArSupport | null {
  const [support, setSupport] = useState<ArSupport | null>(null)
  useEffect(() => {
    can('immersive-ar').then((yes) => setSupport(arSupportOf(navigator.userAgent, yes)))
  }, [])
  return support
}

/** Opens a page of this site in Chrome from another Android browser. */
export const chromeLink = (path: string) =>
  `intent://${location.host}${path}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`
