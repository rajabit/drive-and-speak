import { BufferAttribute, BufferGeometry, Matrix3, type Matrix4, type Mesh, Vector3 } from 'three'

export type Piece = {
  mesh: Mesh
  /** From the mesh's own space to the space everything is merged in. */
  matrix: Matrix4
}

const vertex = new Vector3()
const straight = new Matrix3()

/** Adds the triangles that share a corner, so no thin sliver leaves a hole between two seen ones. */
function withNeighbours(index: BufferAttribute, vertices: number, seen: Uint8Array): Uint8Array {
  const used = new Uint8Array(vertices)
  for (let i = 0; i < index.count; i++) if (seen[Math.floor(i / 3)]) used[index.getX(i)] = 1
  return seen.map((_, triangle) =>
    Number([0, 1, 2].some((corner) => used[index.getX(triangle * 3 + corner)])),
  )
}

/**
 * One geometry for pieces that share a material, so they are drawn in one go. The originals are
 * shared with the other pages and stay as they are. `seen` says which triangles to keep.
 */
export function merge(pieces: readonly Piece[], seen?: readonly Uint8Array[]): BufferGeometry {
  const [first] = pieces
  const merged = new BufferGeometry()
  if (!first) return merged
  const names = Object.keys(first.mesh.geometry.attributes)
  const values = new Map(names.map((name) => [name, [] as number[]]))
  const triangles: number[] = []
  let vertices = 0

  pieces.forEach(({ mesh, matrix }, piece) => {
    const { geometry } = mesh
    const { index } = geometry
    if (!index) return
    straight.getNormalMatrix(matrix)
    const { count } = geometry.getAttribute('position')
    const shown = seen?.[piece]
    const keep = shown && withNeighbours(index, count, shown)
    const moved = new Int32Array(count).fill(-1)
    for (let i = 0; i < index.count; i++) {
      if (keep && !keep[Math.floor(i / 3)]) continue
      const from = index.getX(i)
      if (moved[from] === -1) {
        moved[from] = vertices++
        for (const name of names) {
          const list = values.get(name) as number[]
          const attribute = geometry.getAttribute(name)
          if (name === 'position' || name === 'normal') {
            // The belt changes shape; asking the mesh gives the shape it has now.
            if (name === 'position') mesh.getVertexPosition(from, vertex).applyMatrix4(matrix)
            else vertex.fromBufferAttribute(attribute, from).applyMatrix3(straight).normalize()
            list.push(vertex.x, vertex.y, vertex.z)
          } else
            for (let part = 0; part < attribute.itemSize; part++)
              list.push(attribute.getComponent(from, part))
        }
      }
      triangles.push(moved[from] as number)
    }
  })

  for (const [name, list] of values) {
    const { itemSize } = first.mesh.geometry.getAttribute(name)
    merged.setAttribute(name, new BufferAttribute(new Float32Array(list), itemSize))
  }
  merged.setIndex(triangles)
  return merged
}
