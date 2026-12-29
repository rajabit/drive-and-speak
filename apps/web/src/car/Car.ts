import {
  type AnchorId,
  actionClipName,
  type LightId,
  type PartId,
  parseCarNodeName,
  partSpec,
} from '@ds/contracts'
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  Box3,
  Color,
  type Group,
  LoopOnce,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three'
import { outlineOf } from './outline'

const BLINK_SECONDS = 0.36
const LAMP_BRIGHTNESS = 4
/** Motorway blue, as in tokens.css. */
const HIGHLIGHT_COLOUR = new Color(0x1f5fa8)

export type LightState = 'on' | 'off' | 'blink'

// GLTFLoader tidies `name` but keeps the original in userData.
const nameOf = (object: Object3D): string => object.userData.name ?? object.name

/** The part a tapped mesh belongs to: its nearest named ancestor. */
export function partOf(object: Object3D | null): PartId | null {
  for (let node = object; node; node = node.parent) {
    const parsed = parseCarNodeName(nameOf(node))
    if (parsed?.kind === 'part') return parsed.id
  }
  return null
}

function meshesIn(object: Object3D): Mesh[] {
  const meshes: Mesh[] = []
  object.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child)
  })
  return meshes
}

const add = <K, V>(map: Map<K, V[]>, key: K, value: V) =>
  map.set(key, [...(map.get(key) ?? []), value])

/**
 * One car on screen. It hides how the GLB is put together, so lessons only talk
 * about parts: open the bonnet, light the brake lights, highlight the horn.
 */
export class Car {
  readonly scene: Group
  private readonly mixer: AnimationMixer
  private readonly actions = new Map<PartId, AnimationAction>()
  private readonly parts = new Map<PartId, Object3D[]>()
  private readonly anchors = new Map<AnchorId, Object3D>()
  private readonly lamps = new Map<LightId, MeshStandardMaterial[]>()
  private readonly lampMeshes = new Set<Mesh>()
  private readonly lights = new Map<LightId, LightState>()
  private readonly openParts = new Set<PartId>()
  private readonly beforeHighlight = new Map<Mesh, Material | Material[]>()
  private readonly outlines: Mesh[] = []
  private readonly swept = new Map<Object3D, Box3>()
  private clock = 0
  /** Size of the closed car, in car space. */
  readonly bounds: Box3
  /** White line round highlighted parts. Only for a canvas with a stencil buffer. */
  outlined = false
  /** Parts jump to their new place, for people whom movement on screen makes unwell. */
  still = false
  /** Called when something starts to change, for pages that only draw when needed. */
  onChange: (() => void) | null = null

  constructor(source: Group, clips: AnimationClip[]) {
    this.scene = source.clone(true)
    this.scene.traverse((node) => {
      const parsed = parseCarNodeName(nameOf(node))
      if (parsed?.kind === 'part') add(this.parts, parsed.id, node)
      if (parsed?.kind === 'anchor') this.anchors.set(parsed.id, node)
      if (parsed?.kind === 'light') this.addLamp(parsed.id, node)
      if (node instanceof Mesh)
        // See-through materials are otherwise drawn twice, back and front. Flat glass gains nothing.
        for (const material of [node.material].flat()) material.forceSinglePass = true
    })
    this.bounds = new Box3().setFromObject(this.scene)
    this.mixer = new AnimationMixer(this.scene)
    for (const id of this.parts.keys()) {
      const clip = clips.find(({ name }) => name === actionClipName(id))
      if (!clip) continue
      const action = this.mixer.clipAction(clip)
      action.setLoop(LoopOnce, 1)
      action.clampWhenFinished = true
      this.actions.set(id, action)
    }
    this.measureSweeps()
  }

  /** Boxes round each part, closed and open together, in car space. */
  private measureSweeps() {
    for (const [, node] of this.eachPart()) this.swept.set(node, new Box3().setFromObject(node))
    for (const [id, action] of this.actions) {
      action.play()
      action.time = action.getClip().duration
      this.mixer.update(0)
      this.scene.updateMatrixWorld(true)
      for (const node of this.partObjects(id)) this.swept.get(node)?.expandByObject(node)
      action.stop()
    }
    this.scene.updateMatrixWorld(true)
  }

  private addLamp(id: LightId, node: Object3D) {
    for (const mesh of meshesIn(node)) {
      if (!(mesh.material instanceof MeshStandardMaterial)) continue
      // Own copy, so one lamp does not light every mesh that shares the material.
      const material = mesh.material.clone()
      material.emissiveIntensity = 0
      mesh.material = material
      this.lampMeshes.add(mesh)
      add(this.lamps, id, material)
    }
  }

  /** True while a part moves or a lamp flashes. */
  get busy() {
    for (const action of this.actions.values()) if (action.isRunning()) return true
    for (const state of this.lights.values()) if (state === 'blink') return true
    return false
  }

  /** Call once per frame. */
  update(seconds: number) {
    this.mixer.update(seconds)
    this.clock += seconds
    const lit = Math.floor(this.clock / BLINK_SECONDS) % 2 === 0
    for (const [id, state] of this.lights) if (state === 'blink') this.shine(id, lit)
  }

  private shine(id: LightId, lit: boolean) {
    for (const material of this.lamps.get(id) ?? [])
      material.emissiveIntensity = lit ? LAMP_BRIGHTNESS : 0
  }

  setLight(id: LightId, state: LightState) {
    if (state === 'blink') this.clock = 0
    this.lights.set(id, state)
    this.shine(id, state !== 'off')
    this.onChange?.()
  }

  isOpen(id: PartId) {
    return this.openParts.has(id)
  }

  /** Moves a part to its open or closed position and leaves it there. */
  setOpen(id: PartId, open: boolean) {
    const action = this.actions.get(id)
    if (!action || this.isOpen(id) === open) return
    if (open) this.openParts.add(id)
    else this.openParts.delete(id)
    const wasPlaying = action.isRunning()
    action.paused = false
    action.timeScale = open ? 1 : -1
    const { duration } = action.getClip()
    if (this.still) action.time = open ? duration : 0
    else if (!wasPlaying) action.time = open ? 0 : duration
    action.enabled = true
    action.play()
    this.onChange?.()
  }

  /** Holds a part partway through its movement: 0 is at rest, 1 is as far as it goes. */
  setPartway(id: PartId, fraction: number) {
    const action = this.actions.get(id)
    if (!action) return
    action.enabled = true
    action.paused = true
    action.time = fraction * action.getClip().duration
    action.play()
    this.mixer.update(0)
    this.onChange?.()
  }

  /** Presses a part and lets go: horn, pedals, wiper stalk. */
  press(id: PartId) {
    const action = this.actions.get(id)
    if (!action || this.isOpen(id)) return
    const { lights = [], works } = partSpec(id)
    this.setOpen(id, true)
    if (works) this.press(works as PartId)
    for (const light of lights) this.setLight(light, 'on')
    setTimeout(
      () => {
        this.setOpen(id, false)
        for (const light of lights) this.setLight(light, 'off')
      },
      action.getClip().duration * 1000 + 250,
    )
  }

  /** Does whatever the part does: moves it, and switches its lamps on or off. */
  use(id: PartId) {
    const spec = partSpec(id)
    if (spec.springs) return this.press(id)
    if (spec.action === 'clip') this.setOpen(id, !this.isOpen(id))
    for (const light of spec.lights ?? []) {
      const lit = (this.lights.get(light) ?? 'off') !== 'off'
      const flashes = light.includes('indicator')
      this.setLight(light, lit ? 'off' : flashes ? 'blink' : 'on')
    }
  }

  /** Closes everything and switches all lamps off. */
  reset() {
    for (const id of [...this.openParts]) this.setOpen(id, false)
    for (const id of this.lights.keys()) this.setLight(id, 'off')
    this.highlight([])
  }

  highlight(ids: readonly PartId[]) {
    for (const [mesh, material] of this.beforeHighlight) {
      for (const tinted of [mesh.material].flat()) tinted.dispose()
      mesh.material = material
    }
    this.beforeHighlight.clear()
    for (const line of this.outlines) line.removeFromParent()
    this.outlines.length = 0
    this.onChange?.()
    const meshes = new Set(ids.flatMap((id) => this.partObjects(id)).flatMap(meshesIn))
    for (const mesh of meshes) {
      if (this.outlined) {
        const outline = outlineOf(mesh)
        mesh.add(...outline)
        this.outlines.push(...outline)
      }
      if (this.lampMeshes.has(mesh)) continue
      this.beforeHighlight.set(mesh, mesh.material)
      const tint = (material: Material) => {
        const copy = material.clone()
        if (copy instanceof MeshStandardMaterial) {
          // Repainting as well as glowing keeps the part blue on white and on black.
          copy.color.lerp(HIGHLIGHT_COLOUR, 0.8)
          copy.emissive.copy(HIGHLIGHT_COLOUR)
          copy.emissiveMap = null
          copy.emissiveIntensity = 0.45
        }
        if (copy.transparent) copy.opacity = Math.max(copy.opacity, 0.6)
        return copy
      }
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material)
    }
  }

  partObjects(id: PartId): readonly Object3D[] {
    return this.parts.get(id) ?? []
  }

  /** The room a part takes up in car space, wherever it is in its movement. */
  sweepOf(node: Object3D): Box3 {
    return this.swept.get(node) ?? this.bounds
  }

  /** Lamps sit in front of the part they belong to, but are not inside it. */
  isLamp(object: Object3D) {
    return object instanceof Mesh && this.lampMeshes.has(object)
  }

  /** Every tappable node with its part; parts such as the tyres have several. */
  *eachPart(): Generator<[PartId, Object3D]> {
    for (const [id, nodes] of this.parts) for (const node of nodes) yield [id, node]
  }

  /** World position of a named point, for placing cameras and people. */
  anchor(id: AnchorId, target = new Vector3()): Vector3 {
    return this.anchors.get(id)?.getWorldPosition(target) ?? target.set(0, 1.2, 0)
  }

  /** Frees graphics memory. React may mount the same car again, so it must keep working. */
  dispose() {
    this.highlight([])
    this.mixer.stopAllAction()
    this.openParts.clear()
    for (const material of [...this.lamps.values()].flat()) material.dispose()
  }
}
