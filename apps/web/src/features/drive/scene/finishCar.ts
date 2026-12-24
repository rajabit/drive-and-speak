import type { PartId } from '@ds/contracts'
import { type Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import type { Car } from '../../../car/Car'
import type { PanoramaUniforms } from './Panorama'
import { MirrorMaterial } from './shaders'

const WINDOWS: readonly PartId[] = ['windscreen', 'side-window', 'rear-window']
const MIRRORS: readonly PartId[] = ['rear-view-mirror', 'wing-mirror']

const meshesOf = (car: Car, ids: readonly PartId[]) => {
  const meshes: Mesh[] = []
  for (const id of ids)
    for (const object of car.partObjects(id))
      object.traverse((child) => {
        if (child instanceof Mesh) meshes.push(child)
      })
  return meshes
}

const isMirrorGlass = (material: Material) =>
  /mirror/i.test(material.name) ||
  (material instanceof MeshStandardMaterial && material.metalness >= 0.8)

/** Real refraction draws the whole scene twice, which a phone cannot afford. */
function clearGlass(material: Material): Material {
  const glass = material.clone()
  glass.transparent = true
  glass.opacity = Math.min(glass.opacity, 0.12)
  glass.depthWrite = false
  if (glass instanceof MeshPhysicalMaterial) glass.transmission = 0
  return glass
}

/** Makes the windows see-through and the mirrors reflect the street. Returns the undo. */
export function finishCar(car: Car, panorama: PanoramaUniforms): () => void {
  const originals = new Map<Mesh, Material | Material[]>()
  const added: Material[] = []
  const mirror = new MirrorMaterial(panorama)
  added.push(mirror)

  const change = (mesh: Mesh, by: (material: Material) => Material) => {
    originals.set(mesh, mesh.material)
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(by) : by(mesh.material)
  }
  for (const mesh of meshesOf(car, WINDOWS))
    change(mesh, (material) => {
      const glass = clearGlass(material)
      added.push(glass)
      return glass
    })
  for (const mesh of meshesOf(car, MIRRORS))
    change(mesh, (material) => (isMirrorGlass(material) ? mirror : material))

  return () => {
    for (const [mesh, material] of originals) mesh.material = material
    for (const material of added) material.dispose()
  }
}

const missed = () => {}

/** Lets taps through the windows, so looking at the road is not taken for an answer. */
export function ignoreWindowTaps(car: Car): () => void {
  const windows = meshesOf(car, WINDOWS)
  for (const mesh of windows) mesh.raycast = missed
  return () => {
    // Uncovers the method every mesh shares.
    for (const mesh of windows) Reflect.deleteProperty(mesh, 'raycast')
  }
}
