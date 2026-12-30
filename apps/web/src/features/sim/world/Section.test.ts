import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { crossroadsOn, PLACES, type Place } from '../places'
import { Section, showOnlySeen } from './Section'

const [east, west] = [crossroadsOn('east'), crossroadsOn('west')]
const outer = PLACES.find(({ x }) => x === 320) as Place

/** Three blocks: in the middle, at the east end and at the west end. */
function model() {
  const group = new Group()
  for (const [name, x] of [
    ['middle__brick', 0],
    ['end-east__brick', 60],
    ['end-west__brick', -60],
  ] as const) {
    const mesh = new Mesh(new BoxGeometry(4, 4, 4), new MeshBasicMaterial({ name: 'brick' }))
    mesh.name = name
    mesh.position.x = x
    group.add(mesh)
  }
  return group
}

function lookFrom(x: number, z: number, towardsX: number) {
  const camera = new PerspectiveCamera(58, 1.6, 0.1, 400)
  camera.position.set(x, 1, z)
  camera.lookAt(towardsX, 1, z)
  camera.updateMatrixWorld()
  return camera
}

const shown = ({ group }: Section) =>
  group.visible ? group.children.filter(({ visible }) => visible).map(({ name }) => name) : []

describe('a section that stands at two places', () => {
  const material = new MeshBasicMaterial()
  const stock = model()
  const sections = [east, west].map((place) => new Section(place, stock, () => material))
  const [atEast, atWest] = sections as [Section, Section]

  it('shares its buffers', () => {
    const [first] = atEast.group.children as Mesh[]
    const [second] = atWest.group.children as Mesh[]
    expect(first?.geometry).toBe(second?.geometry)
  })

  it('has no houses across the road that goes on', () => {
    const closed = new Section(outer, stock, () => material)
    expect(closed.group.children.map(({ name }) => name)).toEqual([
      'middle__brick',
      'end-east__brick',
    ])
  })

  it('draws only what each camera has in view', () => {
    const ahead = lookFrom(east.x - 40, east.z, east.x)
    const behind = lookFrom(east.x - 40, east.z, east.x - 80)
    showOnlySeen(sections, ahead)
    expect(shown(atEast)).toEqual(['middle__brick'])
    expect(shown(atWest)).toEqual([])
    showOnlySeen(sections, behind)
    expect(shown(atEast)).toEqual([])
    expect(shown(atWest)).toEqual(['middle__brick'])
  })

  it('is hidden by the houses along the first road', () => {
    showOnlySeen(sections, lookFrom(2.5, 50, 100))
    expect(shown(atEast)).toEqual([])
  })
})
