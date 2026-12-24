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
  type Group,
  LoopOnce,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three'

const BLINK_SECONDS = 0.36
const LAMP_BRIGHTNESS = 4
const HIGHLIGHT_COLOUR = 0x1f5fa8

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
  private clock = 0

  constructor(source: Group, clips: AnimationClip[]) {
    this.scene = source.clone(true)
    this.scene.traverse((node) => {
      const parsed = parseCarNodeName(nameOf(node))
      if (parsed?.kind === 'part') add(this.parts, parsed.id, node)
      if (parsed?.kind === 'anchor') this.anchors.set(parsed.id, node)
      if (parsed?.kind === 'light') this.addLamp(parsed.id, node)
    })
    this.mixer = new AnimationMixer(this.scene)
    for (const id of this.parts.keys()) {
      const clip = clips.find(({ name }) => name === actionClipName(id))
      if (!clip) continue
      const action = this.mixer.clipAction(clip)
      action.setLoop(LoopOnce, 1)
      action.clampWhenFinished = true
      this.actions.set(id, action)
    }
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
    if (!wasPlaying) action.time = open ? 0 : action.getClip().duration
    action.enabled = true
    action.play()
  }

  /** Presses a part and lets go: horn, pedals, wiper stalk. */
  press(id: PartId) {
    const action = this.actions.get(id)
    if (!action) return
    this.setOpen(id, true)
    setTimeout(() => this.setOpen(id, false), action.getClip().duration * 1000 + 250)
  }

  /** Does whatever the part does: moves it, and switches its lamps on or off. */
  use(id: PartId) {
    const spec = partSpec(id)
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
    for (const mesh of ids.flatMap((id) => this.partObjects(id)).flatMap(meshesIn)) {
      if (this.lampMeshes.has(mesh) || this.beforeHighlight.has(mesh)) continue
      this.beforeHighlight.set(mesh, mesh.material)
      const tint = (material: Material) => {
        const copy = material.clone()
        if (copy instanceof MeshStandardMaterial) {
          copy.emissive.set(HIGHLIGHT_COLOUR)
          copy.emissiveMap = null
          copy.emissiveIntensity = 0.7
        }
        return copy
      }
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material)
    }
  }

  partObjects(id: PartId): readonly Object3D[] {
    return this.parts.get(id) ?? []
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
