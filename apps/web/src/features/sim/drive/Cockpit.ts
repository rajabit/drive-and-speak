import type { PartId } from '@ds/contracts'
import {
  BufferAttribute,
  type BufferGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { type Car, partOf } from '../../../car/Car'
import type { Indicator } from '../store'
import { Hinge } from './Hinge'
import { merge, type Piece } from './merge'
import { MIRROR_ASPECT } from './mirror'
import { seenFrom } from './seenFrom'

const WINDOWS: readonly PartId[] = ['windscreen', 'side-window', 'rear-window']
/** Parts the sun reaches. The others are under the roof, which the light does not know. */
const OUTSIDE: readonly PartId[] = ['bonnet', 'wing-mirror', 'windscreen-wiper', 'rear-wiper']
/** Share of the sunlight that finds its way into the cabin. */
const SUN_INSIDE = 0.12

const HINGES = {
  steering: 'steering-wheel',
  speedometer: 'speedometer',
  revs: 'rev-counter',
  accelerator: 'accelerator',
  brake: 'brake-pedal',
  stalk: 'indicator-stalk',
} as const satisfies Record<string, PartId>
type HingeName = keyof typeof HINGES

// GLTFLoader tidies `name` but keeps the original in userData.
const nameOf = (object: Object3D): string => object.userData.name ?? object.name

/** The node the animation turns: the needle of a dial, or else the part itself. */
function movingNode(car: Car, id: PartId): Object3D | undefined {
  const [part] = car.partObjects(id)
  return part?.children.find((node) => nameOf(node).startsWith('needle__')) ?? part
}

const materialOf = (mesh: Mesh) => mesh.material as Material

function inTheShade(material: Material): Material {
  const copy = material.clone()
  copy.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= ${SUN_INSIDE};
      reflectedLight.directSpecular *= ${SUN_INSIDE};`,
    )
  }
  copy.customProgramCacheKey = () => 'in-the-shade'
  return copy
}

type DashArrows = {
  left: Mesh
  right: Mesh
  lit: MeshStandardMaterial
  dark: MeshStandardMaterial
}

/** One half of a flat, upright rectangle: the corners on the other side move to the middle. */
function halfOf(geometry: BufferGeometry, side: number): BufferGeometry {
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const middle = (of: typeof uv) => {
    let sum = 0
    for (let i = 0; i < of.count; i++) sum += of.getX(i)
    return sum / of.count
  }
  const x = middle(position)
  const u = middle(uv)
  for (let i = 0; i < position.count; i++) {
    if ((position.getX(i) - x) * side > 0) continue
    position.setX(i, x)
    uv.setX(i, u)
  }
  return geometry
}

/** Spreads the picture of the road behind over a mirror, left and right swapped as in a real one. */
function layPicture(geometry: BufferGeometry, middle: number) {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox as { min: Vector3; max: Vector3 }
  const position = geometry.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  const wide = max.x - min.x
  const high = max.y - min.y
  // As much of the picture as fits without stretching it.
  const across = Math.min(1, wide / high / MIRROR_ASPECT)
  const up = Math.min(1, MIRROR_ASPECT / (wide / high))
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = middle + ((position.getX(i) - min.x) / wide - 0.5) * across
    uv[i * 2 + 1] = 0.5 + ((position.getY(i) - min.y) / high - 0.5) * up
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  return geometry
}

/**
 * What the driver sees of the car, in a few draw calls instead of the whole model's 153. The shared
 * `Car` is hidden, not changed, so other pages still get it whole.
 */
export class Cockpit {
  readonly group = new Group()
  readonly hinges: Record<HingeName, Hinge>
  readonly eye: Vector3
  private dashArrows: DashArrows | null = null
  private readonly made: { dispose(): void }[] = []

  constructor(
    private readonly car: Car,
    renderer: WebGLRenderer,
    behind: Texture | null,
  ) {
    const { scene } = car
    const { made } = this
    // Nobody drives without a belt.
    car.setPartway('seat-belt', 1)
    scene.updateWorldMatrix(true, true)
    const toCar = new Matrix4().copy(scene.matrixWorld).invert()
    const placed = (node: Object3D) => new Matrix4().multiplyMatrices(toCar, node.matrixWorld)
    this.eye = car.anchor('driver-eye').applyMatrix4(toCar)

    const movers = new Map<Object3D, HingeName>()
    const hinge = (name: HingeName) => {
      const node = movingNode(car, HINGES[name])
      if (!node) throw new Error(`The car has no ${HINGES[name]}`)
      movers.set(node, name)
      const made = new Hinge(car, HINGES[name], node)
      const holder = new Group()
      if (node.parent)
        placed(node.parent).decompose(holder.position, holder.quaternion, holder.scale)
      this.group.add(holder.add(made.node))
      return made
    }
    this.hinges = {
      steering: hinge('steering'),
      speedometer: hinge('speedometer'),
      revs: hinge('revs'),
      accelerator: hinge('accelerator'),
      brake: hinge('brake'),
      stalk: hinge('stalk'),
    }

    const still: Piece[] = []
    const moving = new Map<HingeName, Piece[]>()
    const glass: Piece[] = []
    const mirrors: Piece[] = []
    const lamps: Piece[] = []
    scene.traverse((node) => {
      if (!(node instanceof Mesh)) return
      const part = partOf(node)
      for (let up: Object3D | null = node; up; up = up.parent) {
        const name = movers.get(up)
        if (!name) continue
        const matrix = new Matrix4().copy(up.matrixWorld).invert().multiply(node.matrixWorld)
        moving.set(name, [...(moving.get(name) ?? []), { mesh: node, matrix }])
        return
      }
      const piece = { mesh: node, matrix: placed(node) }
      if (car.isLamp(node)) {
        // The other lamps are behind bodywork, or are warnings that stay off.
        if (nameOf(node) === 'light__dash-indicator') lamps.push(piece)
      } else if (materialOf(node).name === 'glass') {
        if (part && WINDOWS.includes(part)) glass.push(piece)
      } else if (materialOf(node).name === 'mirror') mirrors.push(piece)
      else still.push(piece)
    })

    const seen = seenFrom(renderer, still, this.eye)
    const darkScreen = new MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.35 })
    made.push(darkScreen)
    const shades = new Map<string, Material>()
    const shade = (material: Material) => {
      const copy = shades.get(material.name) ?? inTheShade(material)
      if (!shades.has(material.name)) made.push(copy)
      shades.set(material.name, copy)
      return copy
    }
    const alike = new Map<string, { material: Material; pieces: Piece[]; seen: Uint8Array[] }>()
    still.forEach((piece, i) => {
      const triangles = seen[i] as Uint8Array
      if (!triangles.includes(1)) return
      const original = materialOf(piece.mesh)
      const part = partOf(piece.mesh)
      const sunny = original.name === 'paint' || (part !== null && OUTSIDE.includes(part))
      // The sat nav always says to turn right, which would argue with the examiner. It stays off.
      const off = part === 'sat-nav'
      const key = off ? part : `${original.name} ${sunny}`
      const group = alike.get(key) ?? {
        material: off ? darkScreen : sunny ? original : shade(original),
        pieces: [],
        seen: [],
      }
      group.pieces.push(piece)
      group.seen.push(triangles)
      alike.set(key, group)
    })
    for (const { material, pieces, seen } of alike.values())
      this.draw(this.group, merge(pieces, seen), material)
    for (const [name, pieces] of moving) {
      const [first] = pieces
      if (first) this.draw(this.hinges[name].node, merge(pieces), shade(materialOf(first.mesh)))
    }
    for (const lamp of lamps) this.dashArrows = this.splitArrows(lamp)

    const clear = new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.05,
      transparent: true,
      // Just enough to tell that there is glass. Real refraction would draw the street twice.
      opacity: 0.05,
      depthWrite: false,
      forceSinglePass: true,
      side: 2,
    })
    made.push(clear)
    this.draw(this.group, merge(glass), clear).renderOrder = 1

    const reflecting = behind
      ? new MeshBasicMaterial({ map: behind, color: 0xd8dde0 })
      : new MeshStandardMaterial({ color: 0xc8ced4, metalness: 1, roughness: 0.05 })
    made.push(reflecting)
    for (const piece of mirrors) {
      const x = new Vector3().setFromMatrixPosition(piece.matrix).x
      // Each wing mirror shows its own side of the road, the one in the middle shows all of it.
      const middle = Math.abs(x) < 0.3 ? 0.5 : 0.5 + Math.sign(x) * 0.22
      this.draw(this.group, layPicture(merge([piece]), middle), reflecting)
    }
    scene.visible = false
  }

  /** Whether a green arrow is lit at this moment of its flashing. */
  get indicatorLit() {
    return (this.dashArrows?.lit.emissiveIntensity ?? 0) > 0
  }

  /** Chooses which of the two arrows `Car.setLight` lights. */
  pointArrow(side: Indicator) {
    if (!this.dashArrows) return
    const { left, right, lit, dark } = this.dashArrows
    left.material = side === 'left' ? lit : dark
    right.material = side === 'right' ? lit : dark
  }

  /** The car has one lamp for both arrows, and a learner who sees both flash would be misled. */
  private splitArrows(lamp: Piece): DashArrows {
    const lit = lamp.mesh.material as MeshStandardMaterial
    const dark = lit.clone()
    dark.emissiveIntensity = 0
    this.made.push(dark)
    // The driver's left is +X.
    const [left, right] = [1, -1].map((side) =>
      this.draw(this.group, halfOf(merge([lamp]), side), dark),
    ) as [Mesh, Mesh]
    return { left, right, lit, dark }
  }

  private draw(into: Object3D, geometry: BufferGeometry, material: Material) {
    this.made.push(geometry)
    const mesh = new Mesh(geometry, material)
    // Always around the driver, so testing whether it is in view is wasted work.
    mesh.frustumCulled = false
    into.add(mesh)
    return mesh
  }

  dispose() {
    this.car.scene.visible = true
    for (const thing of this.made) thing.dispose()
  }
}
