import {
  Box2,
  type Camera,
  type Object3D,
  type Scene,
  Texture,
  Vector2,
  type WebGLRenderer,
} from 'three'

/** A light map goes over in this many strips. In one go it would hold up a phone for several frames. */
const STRIPS = 8

const nextFrame = () => new Promise(requestAnimationFrame)

async function sendInStrips(renderer: WebGLRenderer, texture: Texture, stop: AbortSignal) {
  const { width, height } = texture
  // First only the room for it
  texture.source.dataReady = false
  texture.mipmapsAutoUpdate = false
  renderer.initTexture(texture)
  texture.source.dataReady = true
  // three.js copies from the picture itself only while it has not seen its texture before
  const picture = new Texture(texture.image)
  const strip = new Box2()
  const at = new Vector2()
  for (let i = 0; i < STRIPS; i++) {
    await nextFrame()
    if (stop.aborted) break
    at.y = Math.floor((i * height) / STRIPS)
    strip.min.copy(at)
    strip.max.set(width, Math.floor(((i + 1) * height) / STRIPS))
    // The smaller copies for the distance, made once from the whole
    texture.mipmapsAutoUpdate = i === STRIPS - 1
    renderer.copyTextureToTexture(picture, texture, strip, at)
  }
  texture.mipmapsAutoUpdate = true
}

/**
 * Brings new things to the graphics card a little at a time, so that no frame is late when they come
 * into view. True once all of it is there; false when `stop` ended it.
 */
export async function warmUp(
  renderer: WebGLRenderer,
  camera: Camera,
  scene: Scene,
  objects: readonly Object3D[],
  textures: readonly Texture[],
  stop: AbortSignal,
): Promise<boolean> {
  for (const texture of textures) {
    await sendInStrips(renderer, texture, stop)
    if (stop.aborted) return false
  }
  for (const object of objects) {
    await nextFrame()
    if (stop.aborted) return false
    await renderer.compileAsync(object, camera, scene)
  }
  return !stop.aborted
}
