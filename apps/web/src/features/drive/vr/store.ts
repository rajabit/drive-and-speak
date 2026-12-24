import { createXRStore } from '@react-three/xr'

/** Pointing with a ray is the only thing a seated learner needs. */
const pointer = {
  // Models of controllers and hands would be downloaded from another site.
  model: false,
  grabPointer: false,
  touchPointer: false,
  teleportPointer: false,
  rayPointer: { rayModel: { maxLength: 1.2 } },
}

export function createVrStore(emulate: boolean) {
  const store = createXRStore({
    // By default the list of controllers comes from another site, which the live site blocks.
    // One entry is enough: every controller has a trigger.
    baseAssetPath: new URL('/xr/', location.origin).href,
    emulate: emulate && { type: 'metaQuest3', inject: true, syntheticEnvironment: false },
    controller: pointer,
    hand: pointer,
    // Steady beats fast: a dropped frame is felt as motion sickness.
    frameRate: 'low',
    foveation: 0.6,
    offerSession: false,
    enterGrantedSession: false,
    domOverlay: false,
    anchors: false,
    hitTest: false,
    meshDetection: false,
    planeDetection: false,
  })
  if (emulate) {
    // The emulator's own panels are drawn with another version of three.js, which stops every frame.
    store.subscribe(({ emulator }) => {
      if (emulator?.devui) emulator.devui.render = () => {}
    })
    // Without panels, move the emulated headset from the console.
    Object.assign(window, { vrEmulator: () => store.getState().emulator })
  }
  return store
}
export type VrStore = ReturnType<typeof createVrStore>
