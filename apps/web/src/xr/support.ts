import { useEffect, useState } from 'react'

/**
 * Whether this device can show the car in the learner's room, and if not, what would help:
 * another browser, Google's AR service, or another device. iPhones and iPads have
 * no WebXR; there our own engine runs in Safari, and Apple's viewer (Quick Look) can stand in for it.
 */
export type ArSupport =
  'ready' | 'quick-look' | 'use-chrome' | 'use-safari' | 'no-ar-service' | 'needs-phone'

/** Headsets have WebXR too, but no way to show the word card over the camera picture. */
export const isAndroidPhone = (agent: string) =>
  /Android/.test(agent) && !/OculusBrowser|Quest| VR /.test(agent)

export function arSupportOf(agent: string, supported: boolean, quickLook = false): ArSupport {
  if (isAndroidPhone(agent)) {
    if (supported) return 'ready'
    const isChrome =
      /Chrome\//.test(agent) && !/SamsungBrowser|OPR\/|EdgA\/|Firefox|; wv\)/.test(agent)
    return isChrome ? 'no-ar-service' : 'use-chrome'
  }
  // An iPad calls itself a Mac, so ask for the viewer first. Pages inside other apps may claim to
  // have it but often cannot open it; they leave "Safari" out of their name.
  if (quickLook && /Safari\//.test(agent)) return 'quick-look'
  return quickLook || /iPhone|iPad/.test(agent) ? 'use-safari' : 'needs-phone'
}

const can = async (mode: XRSessionMode) =>
  (await navigator.xr?.isSessionSupported(mode).catch(() => false)) ?? false

const hasQuickLook = () => document.createElement('a').relList.supports('ar')

/** An iPhone or iPad, in a browser that may use the camera and the motion sensors. */
export const isAppleWithAr = () =>
  arSupportOf(navigator.userAgent, false, hasQuickLook()) === 'quick-look'

/** Null until the browser has answered. */
export function useArSupport(): ArSupport | null {
  const [support, setSupport] = useState<ArSupport | null>(null)
  useEffect(() => {
    can('immersive-ar').then((yes) =>
      setSupport(arSupportOf(navigator.userAgent, yes, hasQuickLook())),
    )
  }, [])
  return support
}

/** Opens a page of this site in Chrome from another Android browser. */
export const chromeLink = (path: string) =>
  `intent://${location.host}${path}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`
