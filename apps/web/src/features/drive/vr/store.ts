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
  return createXRStore({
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
}
export type VrStore = ReturnType<typeof createVrStore>
