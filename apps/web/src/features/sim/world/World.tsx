import { useLoader, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { type Group, ImageBitmapLoader, Mesh, Texture, TextureLoader } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { LAYOUT } from '../layout'
import { type Place, placesFrom, type Section as SectionName } from '../places'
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

/** The places the learner comes to after the street, in this order. */
type LaterSection = Exclude<SectionName, 'street'>
const LATER: readonly LaterSection[] = ['crossroads', 'roundabout', 'centre']

const useModel = (url: string): Group =>
  useLoader(GLTFLoader, url, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder)
  }).scene

/**
 * Everything outside the learner's car, and the light on that car. Suspends while the street loads;
 * the other places follow, one after the other, once the learner can drive.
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
    return { materials, make: (place: Place) => new Section(place, model, materials.get) }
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
      <Standing name="street" model={model} make={street.make} among={standing} />
      {ready && (
        <Suspense fallback={null}>
          <Later names={LATER} street={street.materials} among={standing} />
        </Suspense>
      )}
    </>
  )
}

type StandingProps = {
  name: SectionName
  model: Group
  make: (place: Place) => Section
  among: Section[]
}

/** Puts one kind of section wherever it stands now: the world grows as the learner drives on. */
function Standing({ name, model, make, among }: StandingProps) {
  const round = useSim((state) => state.round)
  // Kept, so that going back and forth makes nothing new
  const made = useMemo(() => ({ make, sections: new Map<Place, Section>() }), [make])
  const sections = useMemo(
    () =>
      placesFrom(round)
        .filter(({ section }) => section === name)
        .map((place) => {
          const section = made.sections.get(place) ?? made.make(place)
          made.sections.set(place, section)
          return section
        }),
    [round, name, made],
  )
  useLayoutEffect(() => {
    among.push(...sections)
    return () => {
      for (const section of sections) among.splice(among.indexOf(section), 1)
    }
  }, [sections, among])
  useEffect(
    () => () => {
      model.traverse((node) => {
        if (node instanceof Mesh) node.geometry.dispose()
      })
    },
    [model],
  )
  return sections.map(({ place, group }) => (
    <primitive key={`${place.x} ${place.z}`} object={group} />
  ))
}

type LaterProps = { names: readonly LaterSection[]; street: Materials; among: Section[] }

/**
 * The same model wherever a section stands. Appears once drawing it can no longer hold up a frame,
 * and only then the next one is fetched.
 */
function Later({ names: [name, ...others], street, among }: LaterProps) {
  const renderer = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const model = useModel(`/models/${name}.glb`)
  // Unpacked away from the main thread, unlike a picture from a TextureLoader
  const [ground, walls] = useLoader(
    ImageBitmapLoader,
    [`/street/${name}-ground.webp`, `/street/${name}-walls.webp`],
    (loader) => {
      loader.setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    },
  ) as [ImageBitmap, ImageBitmap]
  const [warm, setWarm] = useState(false)

  const later = useMemo(() => {
    const light = { ground: lightMap(new Texture(ground)), walls: lightMap(new Texture(walls)) }
    light.ground.needsUpdate = true
    light.walls.needsUpdate = true
    const materials = street.under(light)
    const signals = name === 'crossroads' ? new LitSignals() : null
    const make = (place: Place) => {
      const section = new Section(place, model, materials.get)
      if (signals) section.add(signals.mesh())
      return section
    }
    return { light, materials, signals, make }
  }, [name, model, ground, walls, street])

  useEffect(() => {
    const { light, materials, signals, make } = later
    // One is enough, wherever it stands: all of them are drawn with the same buffers and programs.
    const groups = [make({ section: name as LaterSection, x: 0, z: 0, open: [] }).group]
    const stop = new AbortController()
    const textures = [light.ground, light.walls]
    warmUp(renderer, camera, scene, groups, textures, stop.signal).then((done) => {
      if (done) setWarm(true)
    })
    return () => {
      stop.abort()
      signals?.dispose()
      materials.dispose()
      for (const texture of textures) texture.dispose()
    }
  }, [name, later, renderer, camera, scene])

  if (!warm) return null
  return (
    <>
      <Standing name={name as LaterSection} model={model} make={later.make} among={among} />
      {later.signals && <Changing signals={later.signals} />}
      {others.length > 0 && (
        <Suspense fallback={null}>
          <Later names={others} street={street} among={among} />
        </Suspense>
      )}
    </>
  )
}

/** Draws the traffic lights again when they change. */
function Changing({ signals }: { signals: LitSignals }) {
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    let shown = useSim.getState().signals
    signals.show(shown)
    return useSim.subscribe((state) => {
      if (state.signals === shown) return
      shown = state.signals
      signals.show(shown)
      invalidate()
    })
  }, [signals, invalidate])
  return null
}
