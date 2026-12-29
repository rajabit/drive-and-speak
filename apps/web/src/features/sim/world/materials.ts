import {
  Color,
  DoubleSide,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three'
import { LAYOUT } from '../layout'
import { AROUND_MAX } from './sky'

/** What white stands for in a light map: `LIGHT_MAX` of assets-src/street. */
const LIGHT_MAX = 1.5
/** Vertex colours go up to this, so that a surface can be brighter than its picture. */
const COLOUR_MAX = 4

/** These lie on the ground and use its light map; the rest use that of the walls. */
const ON_GROUND = new Set(['road', 'paving', 'grass', 'decals'])
/** These carry their light in their corners, so they are the same in every section. */
const OWN_LIGHT = new Set(['things', 'bark', 'leaves'])

/** Baked light: how bright each point of the ground and of the walls is. */
export type Light = { ground: Texture; walls: Texture }

/** Sets a picture up as a light map. */
export function lightMap(light: Texture): Texture {
  light.flipY = false
  light.channel = 1
  light.colorSpace = SRGBColorSpace
  light.anisotropy = 4
  return light
}

/** The materials of one section, by name. They take only baked light, so nothing is lit twice. */
export class Materials {
  private readonly made = new Map<string, Material>()

  constructor(
    private readonly pictures: ReadonlyMap<string, Texture>,
    private readonly around: Texture,
    private readonly light: Light,
    private readonly first?: Materials,
  ) {}

  /** For another section: the same pictures and shader programs under its own light. */
  under(light: Light): Materials {
    return new Materials(this.pictures, this.around, light, this)
  }

  readonly get = (name: string): Material => {
    if (this.first && OWN_LIGHT.has(name)) return this.first.get(name)
    const material =
      this.made.get(name) ?? baked(name, this.pictures.get(name) ?? null, this.around, this.light)
    this.made.set(name, material)
    return material
  }

  dispose() {
    for (const material of this.made.values()) material.dispose()
  }
}

/** The repeating pictures in the street's model, by the name of their material. */
export function picturesOf(street: Object3D, anisotropy: number): Map<string, Texture> {
  const pictures = new Map<string, Texture>()
  street.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const { name, map } = node.material as MeshStandardMaterial
    if (!map) return
    map.anisotropy = anisotropy
    pictures.set(name, map)
  })
  return pictures
}
function baked(
  name: string,
  map: Texture | null,
  around: Texture,
  { ground, walls }: Light,
): Material {
  const material = new MeshBasicMaterial({
    name,
    map,
    color: new Color(COLOUR_MAX, COLOUR_MAX, COLOUR_MAX),
    vertexColors: true,
  })
  if (name === 'things') {
    // Cars, posts and bins carry their light in their corners, and in the fourth value their shine
    reflect(material, around, 'diffuseColor.a', 0.07, true)
    return material
  }
  if (name === 'bark') return material
  if (name === 'leaves') {
    material.side = DoubleSide
    material.alphaTest = 0.4
    keepFar(material)
    return material
  }
  material.lightMap = ON_GROUND.has(name) ? ground : walls
  material.lightMapIntensity = Math.PI * LIGHT_MAX
  if (name === 'decals') {
    material.transparent = true
    material.depthWrite = false
    material.polygonOffset = true
    material.polygonOffsetFactor = -2
    material.polygonOffsetUnits = -8
  }
  // The picture says where there is glass: opaque is frame, half clear is glass
  if (name === 'openings')
    reflect(material, around, '(1.0 - sampledDiffuseColor.a) * 2.0', 0.13, false)
  return material
}

/** Glass and paint show the other side of the street. `shine` is GLSL for how much, `least` seen straight on. */
function reflect(
  material: MeshBasicMaterial,
  around: Texture,
  shine: string,
  least: number,
  glint: boolean,
) {
  const sun = new Vector3(...(LAYOUT.sunDirection as [number, number, number])).normalize()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.around = { value: around }
    shader.uniforms.sunWay = { value: sun }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOut;\nvarying vec3 vRay;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vOut = mat3(modelMatrix) * normal;
        vRay = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOut;
        varying vec3 vRay;
        uniform sampler2D around;
        uniform vec3 sunWay;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 ray = normalize(vRay);
        vec3 facing = normalize(vOut);
        vec3 back = reflect(ray, facing);
        float share = ${shine} * (${least} + ${1 - least} * pow(1.0 - max(dot(-ray, facing), 0.0), 5.0));
        vec2 at = vec2(atan(back.z, back.x) * 0.15915494 + 0.5, asin(clamp(back.y, -1.0, 1.0)) * 0.31830989 + 0.5);
        outgoingLight = mix(outgoingLight, textureLod(around, at, 0.0).rgb * ${AROUND_MAX.toFixed(2)}, share);
        ${glint ? 'outgoingLight += vec3(1.0, 0.92, 0.78) * share * 90.0 * pow(max(dot(back, sunWay), 0.0), 900.0);' : ''}
        diffuseColor.a = 1.0;
        #include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => material.name
}

/** Shrinking a picture of leaves fades its edges, and far trees would go bald: count them fuller there. */
function keepFar(material: MeshBasicMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `vec2 texels = vMapUv * vec2(textureSize(map, 0));
      vec2 stepX = dFdx(texels), stepY = dFdy(texels);
      float shrunk = max(0.0, 0.5 * log2(max(dot(stepX, stepX), dot(stepY, stepY))));
      diffuseColor.a *= 1.0 + shrunk * 0.3;
      #include <alphatest_fragment>
      diffuseColor.a = 1.0;`,
    )
  }
  material.customProgramCacheKey = () => material.name
}
