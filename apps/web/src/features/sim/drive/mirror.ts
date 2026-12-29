import {
  HalfFloatType,
  type Object3D,
  PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three'

export const MIRROR_ASPECT = 3
const HEIGHT = 128
/** Degrees from top to bottom; about 45 from side to side. */
const VIEW = 16
/** The mirror is small and the road behind changes slowly. */
const EVERY = 3
const FAR = 150

/** The street behind the car, drawn small and now and then, for the mirrors to show. */
export class RoadBehind {
  private readonly target = new WebGLRenderTarget(HEIGHT * MIRROR_ASPECT, HEIGHT, {
    // The picture is not yet adjusted for the screen, and dark greys need the finer steps.
    type: HalfFloatType,
  })
  /** Belongs in the car. Looks out of the back, from behind everything it could see of the car. */
  readonly camera = new PerspectiveCamera(VIEW, MIRROR_ASPECT, 0.5, FAR)
  private frames = 0

  constructor() {
    this.camera.position.set(0, 1.25, -2.1)
    this.camera.rotation.x = -0.04
  }

  get texture() {
    return this.target.texture
  }

  /** Call every frame. `car` is left out of the picture. */
  update(renderer: WebGLRenderer, scene: Scene, car: Object3D) {
    if (this.frames++ % EVERY !== 0) return
    const { shadowMap } = renderer
    const { autoUpdate } = shadowMap
    car.visible = false
    shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.target)
    renderer.render(scene, this.camera)
    renderer.setRenderTarget(null)
    shadowMap.autoUpdate = autoUpdate
    car.visible = true
  }

  dispose() {
    this.target.dispose()
  }
}
