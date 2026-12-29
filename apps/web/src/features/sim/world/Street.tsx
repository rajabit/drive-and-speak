import { useLoader, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BackSide,
  Box3,
  type Camera,
  Color,
  DoubleSide,
  EquirectangularReflectionMapping,
  Frustum,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { LAYOUT } from '../layout'

const MODEL = '/models/street.glb'
const PICTURES = ['light-ground', 'light-walls', 'sky', 'around'].map((n) => `/street/${n}.webp`)

/** What white stands for in each picture: `LIGHT_MAX`, `SKY_MAX` and `AROUND_MAX` of assets-src/street. */
const LIGHT_MAX = 1.5
const SKY_MAX = 1.6
const AROUND_MAX = 1.6
/** Vertex colours go up to this, so that a surface can be brighter than its picture. */
const COLOUR_MAX = 4

/** Sunlight that the street was baked with, and the haze, which is the sky just above the horizon. */
const SUN = new Color(3.6, 3.28, 2.62)
const HAZE = new Color(0.2, 0.27, 0.315)
const HAZE_DENSITY = 0.0028

/** From here on the learner can see round the corners into the road across the end. */
const SIDE_ROADS_SHOW_Z = LAYOUT.cross.centreZ - 32

/** These lie on the ground and use its light map; the rest use that of the walls. */
const ON_GROUND = new Set(['road', 'paving', 'grass', 'decals'])

/** Everything outside the learner's car, and the light on that car. Suspends while it loads. */
export function Street() {
  const renderer = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  const gltf = useLoader(GLTFLoader, MODEL, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
  })
  const [ground, walls, sky, around] = useLoader(TextureLoader, PICTURES) as [
    Texture,
    Texture,
    Texture,
    Texture,
  ]

  const street = useMemo(() => {
    const sharpest = renderer.capabilities.getMaxAnisotropy()
    for (const light of [ground, walls]) {
      light.flipY = false
      light.channel = 1
      light.colorSpace = SRGBColorSpace
      light.anisotropy = 4
    }
    around.mapping = EquirectangularReflectionMapping
    around.colorSpace = SRGBColorSpace
    dress(gltf.scene, { ground, walls, around }, Math.min(8, sharpest))
    return gltf.scene
  }, [gltf, ground, walls, around, renderer])
  const dome = useMemo(() => skyDome(sky), [sky])

  useEffect(() => {
    // Asked anew for every camera, so the mirrors get their own answer
    const look = scene.onBeforeRender
    scene.onBeforeRender = (_renderer, _scene, camera) => showOnlySeen(street, camera)
    return () => {
      scene.onBeforeRender = look
    }
  }, [scene, street])
  useEffect(() => {
    const before = [scene.environment, scene.environmentIntensity] as const
    scene.environment = around
    scene.environmentIntensity = AROUND_MAX
    // While everything is still on its way to the graphics card, a frame can come out without the
    // windows or the markings on the road. Nothing moves yet, so ask for another.
    const later = [100, 600, 1500].map((wait) => setTimeout(invalidate, wait))
    return () => {
      later.forEach(clearTimeout)
      ;[scene.environment, scene.environmentIntensity] = before
    }
  }, [scene, around, invalidate])

  return (
    <>
      <fogExp2 attach="fog" args={[HAZE, HAZE_DENSITY]} />
      {/* Only the cars see this light. The street carries its own, sun and shadows included. */}
      <directionalLight
        color={SUN}
        position={LAYOUT.sunDirection as [number, number, number]}
        intensity={1}
      />
      <primitive object={dome} />
      <primitive object={street} />
    </>
  )
}

const seen = new Frustum()
const view = new Matrix4()

/** Boxes fit stretches of road far better than the spheres three.js tests, and houses hide the side roads. */
function showOnlySeen(street: Object3D, camera: Camera) {
  view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  seen.setFromProjectionMatrix(view)
  const x = camera.matrixWorld.elements[12]
  const z = camera.matrixWorld.elements[14]
  const inStreet = Math.abs(x) < 6 && z < SIDE_ROADS_SHOW_Z
  for (const part of street.children) {
    const { box, side } = part.userData as { box: Box3; side: boolean }
    part.visible = !(side && inStreet) && seen.intersectsBox(box)
  }
}

type Light = { ground: Texture; walls: Texture; around: Texture }

/** Gives the street its baked light. Its materials take no other, so it is never lit twice. */
function dress(root: Object3D, light: Light, anisotropy: number) {
  const made = new Map<string, Material>()
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const name = (object.material as Material).name
    let material = made.get(name)
    if (!material) {
      const map = (object.material as MeshBasicMaterial).map
      if (map) map.anisotropy = anisotropy
      material = baked(name, map, light)
      made.set(name, material)
    }
    object.material = material
    object.matrixAutoUpdate = false
    object.updateMatrix()
    object.frustumCulled = false
    object.userData.box = new Box3().setFromObject(object)
    object.userData.side = /^cross-(left|right)/.test(object.name)
    if (name === 'decals') object.renderOrder = 1
  })
}

function baked(name: string, map: Texture | null, { ground, walls, around }: Light): Material {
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

/** The sky, always centred on whoever looks, mirrors included. */
function skyDome(sky: Texture) {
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
