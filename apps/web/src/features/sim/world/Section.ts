import {
  Box3,
  type Camera,
  Frustum,
  Group,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
} from 'three'
import type { Place } from '../places'
import { type Area, areasFor, isInside, isInTheWay, isPlaceSeen, onlyPlaceSeen } from './hidden'

type Part = { mesh: Mesh; box: Box3; areas: readonly Area[] | null }

/** One section of the world at one place. Its buffers are those of the model, however often it stands. */
export class Section {
  readonly group = new Group()
  private readonly parts: Part[] = []

  constructor(
    readonly place: Place,
    model: Object3D,
    material: (name: string) => Material,
  ) {
    this.group.position.set(place.x, 0, place.z)
    this.group.updateMatrixWorld()
    // Until somebody has looked
    this.group.visible = false
    model.updateMatrixWorld()
    model.traverse((node) => {
      if (!(node instanceof Mesh) || isInTheWay(place, node.name)) return
      const { name } = node.material as Material
      const mesh = new Mesh(node.geometry, material(name))
      mesh.name = node.name
      mesh.applyMatrix4(node.matrixWorld)
      if (name === 'decals') mesh.renderOrder = 1
      this.add(mesh, areasFor(place, node.name))
    })
  }

  /** A mesh that stays where it is, in metres of this section. `areas`: where it can be seen from. */
  add(mesh: Mesh, areas: Part['areas'] = null) {
    this.group.add(mesh)
    mesh.updateMatrix()
    mesh.matrixAutoUpdate = false
    mesh.updateMatrixWorld(true)
    mesh.frustumCulled = false
    this.parts.push({ mesh, box: new Box3().setFromObject(mesh), areas })
  }

  /** Frees its buffers. The materials belong to whoever made them. */
  dispose() {
    for (const { mesh } of this.parts) mesh.geometry.dispose()
  }

  show(only: Place | null, x: number, z: number) {
    this.group.visible = isPlaceSeen(this.place, only, x)
    if (!this.group.visible) return
    for (const { mesh, box, areas } of this.parts)
      mesh.visible =
        (areas === null || isInside(areas, this.place, x, z)) && seen.intersectsBox(box)
  }
}

const seen = new Frustum()
const view = new Matrix4()

/** Boxes fit stretches of road far better than the spheres three.js tests, and houses hide a lot. */
export function showOnlySeen(sections: readonly Section[], camera: Camera) {
  view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  seen.setFromProjectionMatrix(view)
  const x = camera.matrixWorld.elements[12]
  const z = camera.matrixWorld.elements[14]
  const only = onlyPlaceSeen(x, z)
  for (const section of sections) section.show(only, x, z)
}
