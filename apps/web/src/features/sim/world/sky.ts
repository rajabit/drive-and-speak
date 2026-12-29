import {
  BackSide,
  Color,
  EquirectangularReflectionMapping,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
} from 'three'

/** What white stands for in the pictures: `SKY_MAX` and `AROUND_MAX` of assets-src/street. */
const SKY_MAX = 1.6
export const AROUND_MAX = 1.6

/** Sunlight that the world was baked with, and the haze, which is the sky just above the horizon. */
export const SUN = new Color(3.6, 3.28, 2.62)
export const HAZE = new Color(0.2, 0.27, 0.315)
export const HAZE_DENSITY = 0.0028

/** The street all round, for glass and paint to reflect. */
export function reflection(around: Texture): Texture {
  around.mapping = EquirectangularReflectionMapping
  around.colorSpace = SRGBColorSpace
  return around
}

/** The sky, always centred on whoever looks, mirrors included. */
export function skyDome(sky: Texture) {
  const below = 0.12
  sky.colorSpace = SRGBColorSpace
  sky.wrapS = RepeatWrapping
  // Seen from the inside, and stretched a little below the horizon
  sky.repeat.set(-1, 1 + below)
  sky.offset.y = -below
  sky.generateMipmaps = false
  sky.minFilter = LinearFilter
  const dome = new Mesh(
    new SphereGeometry(20, 32, 12, 0, Math.PI * 2, 0, (Math.PI / 2) * (1 + below)),
    new MeshBasicMaterial({
      map: sky,
      color: new Color(SKY_MAX, SKY_MAX, SKY_MAX),
      side: BackSide,
      fog: false,
      // Drawn first and behind everything, so its size does not matter, however short-sighted the camera
      depthTest: false,
      depthWrite: false,
      // A smooth sky shows the steps between its shades
      dithering: true,
    }),
  )
  dome.name = 'sky'
  dome.renderOrder = -1
  dome.frustumCulled = false
  dome.matrixAutoUpdate = false
  dome.matrixWorldAutoUpdate = false
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    dome.matrixWorld.copyPosition(camera.matrixWorld)
  }
  return dome
}
