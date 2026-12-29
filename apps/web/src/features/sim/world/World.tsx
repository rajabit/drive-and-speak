import { useLoader, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { type Group, ImageBitmapLoader, Texture, TextureLoader } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { LAYOUT } from '../layout'
import { PLACES, type Section as SectionName } from '../places'
import { useSim } from '../store'
import { lightMap, Materials, picturesOf } from './materials'
import { Section, showOnlySeen } from './Section'
import { LitSignals } from './signals'
import { AROUND_MAX, HAZE, HAZE_DENSITY, reflection, SUN, skyDome } from './sky'
import { warmUp } from './warmUp'

const STREET = '/models/street.glb'
const STREET_PICTURES = ['light-ground', 'light-walls', 'sky', 'around'].map(
  (name) => `/street/${name}.webp`,
)
const CROSSROADS = '/models/crossroads.glb'
const CROSSROADS_LIGHT = ['/street/crossroads-ground.webp', '/street/crossroads-walls.webp']

const useModel = (url: string): Group =>
  useLoader(GLTFLoader, url, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
  }).scene

const placesOf = (name: SectionName) => PLACES.filter(({ section }) => section === name)

/**
 * Everything outside the learner's car, and the light on that car. Suspends while the street loads;
 * the crossroads follows once the learner can drive.
 */
export function World() {
  const renderer = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  const ready = useSim((state) => state.ready)
  const model = useModel(STREET)
  const [ground, walls, sky, around] = useLoader(TextureLoader, STREET_PICTURES) as [
    Texture,
    Texture,
    Texture,
    Texture,
  ]
  /** All that stands in the world now. */
  const [standing] = useState<Section[]>(() => [])

  const street = useMemo(() => {
    const pictures = picturesOf(model, Math.min(8, renderer.capabilities.getMaxAnisotropy()))
    const light = { ground: lightMap(ground), walls: lightMap(walls) }
    const materials = new Materials(pictures, reflection(around), light)
    const sections = placesOf('street').map((place) => new Section(place, model, materials.get))
    return { materials, sections }
  }, [model, ground, walls, around, renderer])
  const dome = useMemo(() => skyDome(sky), [sky])

  useEffect(() => () => street.materials.dispose(), [street])
  useEffect(
    () => () => {
      dome.geometry.dispose()
      dome.material.dispose()
    },
    [dome],
  )
  useLayoutEffect(() => {
    // Asked anew for every camera, so the mirrors get their own answer
    const look = scene.onBeforeRender
    scene.onBeforeRender = (_renderer, _scene, camera) => showOnlySeen(standing, camera)
    return () => {
      scene.onBeforeRender = look
    }
  }, [scene, standing])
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
      {/* Only the cars see this light. The world carries its own, sun and shadows included. */}
      <directionalLight
        color={SUN}
        position={LAYOUT.sunDirection as [number, number, number]}
        intensity={1}
      />
      <primitive object={dome} />
      <Standing sections={street.sections} among={standing} />
      {/* The place to release what is far behind: a section taken away gives its memory back. */}
      {ready && (
        <Suspense fallback={null}>
          <Crossroads street={street.materials} among={standing} />
        </Suspense>
      )}
    </>
  )
}

/** Puts sections in the world, and takes them away again. */
function Standing({ sections, among }: { sections: readonly Section[]; among: Section[] }) {
  useLayoutEffect(() => {
    among.push(...sections)
    return () => {
      among.splice(among.indexOf(sections[0] as Section), sections.length)
    }
  }, [sections, among])
  useEffect(
    () => () => {
      for (const section of sections) section.dispose()
    },
    [sections],
  )
  return sections.map((section) => (
    <primitive key={`${section.place.x} ${section.place.z}`} object={section.group} />
  ))
}

/** The same crossroads wherever it stands. Appears once drawing it can no longer hold up a frame. */
function Crossroads({ street, among }: { street: Materials; among: Section[] }) {
  const renderer = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const invalidate = useThree((state) => state.invalidate)
  const model = useModel(CROSSROADS)
  // Unpacked away from the main thread, unlike a picture from a TextureLoader
  const [ground, walls] = useLoader(ImageBitmapLoader, CROSSROADS_LIGHT, (loader) => {
    loader.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  }) as [ImageBitmap, ImageBitmap]
  const [warm, setWarm] = useState(false)

  const crossroads = useMemo(() => {
    const light = { ground: lightMap(new Texture(ground)), walls: lightMap(new Texture(walls)) }
    light.ground.needsUpdate = true
    light.walls.needsUpdate = true
    const materials = street.under(light)
    const signals = new LitSignals()
    const sections = placesOf('crossroads').map((place) => {
      const section = new Section(place, model, materials.get)
      section.add(signals.mesh())
      return section
    })
    return { light, materials, signals, sections }
  }, [model, ground, walls, street])

  useEffect(() => {
    const { light, materials, signals, sections } = crossroads
    const groups = sections.map(({ group }) => group)
    const stop = new AbortController()
    const textures = [light.ground, light.walls]
    warmUp(renderer, camera, scene, groups, textures, stop.signal).then((done) => {
      if (done) setWarm(true)
    })
    return () => {
      stop.abort()
      signals.dispose()
      materials.dispose()
      for (const texture of textures) texture.dispose()
    }
  }, [crossroads, renderer, camera, scene])
  useEffect(() => {
    const { signals } = crossroads
    let shown = useSim.getState().signals
    signals.show(shown)
    return useSim.subscribe((state) => {
      if (state.signals === shown) return
      shown = state.signals
      signals.show(shown)
      invalidate()
    })
  }, [crossroads, invalidate])

  return warm && <Standing sections={crossroads.sections} among={among} />
}
