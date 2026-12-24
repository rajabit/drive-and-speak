import { useEffect, useState } from 'react'
import type { VrStore } from './store'
import type { VrWorld } from './VrWorld'

/** The headset code, loaded only on devices that can use it. */
export type VrKit = { store: VrStore; World: typeof VrWorld }

/** For development without a headset: open /drive?vr-emulator. */
const emulated = () =>
  import.meta.env.DEV && new URLSearchParams(location.search).has('vr-emulator')

export function useVr(): VrKit | null {
  const [kit, setKit] = useState<VrKit | null>(null)
  useEffect(() => {
    let store: VrStore | undefined
    let unmounted = false
    async function load() {
      const supported = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)
      if (!supported && !emulated()) return
      // A desktop browser has `navigator.xr` without a headset, and the emulator will not replace it.
      if (!supported) Reflect.deleteProperty(Navigator.prototype, 'xr')
      const [{ createVrStore }, { VrWorld }] = await Promise.all([
        import('./store'),
        import('./VrWorld'),
      ])
      if (unmounted) return
      store = createVrStore(!supported)
      setKit({ store, World: VrWorld })
    }
    load()
    return () => {
      unmounted = true
      store?.getState().session?.end()
      store?.destroy()
    }
  }, [])
  return kit
}
