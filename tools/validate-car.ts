/** Checks a car GLB against the contract in packages/contracts/src/parts.ts. */
import { statSync } from 'node:fs'
import {
  ANCHOR_IDS,
  actionClipName,
  LIGHT_IDS,
  PART_IDS,
  PARTS,
  parseCarNodeName,
} from '@ds/contracts'
import { getBounds, type Node, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

const MAX_MB = 8
const MAX_TRIANGLES = 150_000
const file = process.argv[2] ?? 'apps/web/public/models/car.glb'
const errors: string[] = []

await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const root = (await io.read(file)).getRoot()

const nodes = new Map<string, Node[]>()
for (const node of root.listNodes()) {
  const name = node.getName()
  const parsed = parseCarNodeName(name)
  if (parsed) {
    const key = `${parsed.kind}__${parsed.id}`
    nodes.set(key, [...(nodes.get(key) ?? []), node])
  } else if (/^(part|light|anchor)__/.test(name)) {
    errors.push(`unknown name "${name}"`)
  }
}

const clips = new Set(root.listAnimations().map((animation) => animation.getName()))
for (const id of PART_IDS) {
  if (!nodes.has(`part__${id}`)) errors.push(`missing part__${id}`)
  if (PARTS[id].action === 'clip' && !clips.has(actionClipName(id)))
    errors.push(`missing clip ${actionClipName(id)}`)
}
for (const id of LIGHT_IDS) if (!nodes.has(`light__${id}`)) errors.push(`missing light__${id}`)
for (const id of ANCHOR_IDS) if (!nodes.has(`anchor__${id}`)) errors.push(`missing anchor__${id}`)

const materials = new Set(root.listMaterials().map((material) => material.getName()))
if (!materials.has('mirror'))
  errors.push('missing material "mirror": the driving test makes it reflect the street')

function centreX(id: string): number | null {
  const node = nodes.get(`part__${id}`)?.[0]
  if (!node) return null
  const { min, max } = getBounds(node)
  return (min[0] + max[0]) / 2
}

// The car faces +Z, so the driver's right is -X and "left to right" means falling x.
const wheel = centreX('steering-wheel')
if (wheel !== null && wheel >= -0.1)
  errors.push(`steering wheel is not on the right (x = ${wheel.toFixed(2)})`)
const clutch = centreX('clutch')
const brake = centreX('brake-pedal')
const accelerator = centreX('accelerator')
if (
  clutch !== null &&
  brake !== null &&
  accelerator !== null &&
  !(clutch > brake && brake > accelerator)
)
  errors.push('pedals must run clutch, brake, accelerator from left to right')

const scene = root.listScenes()[0]
if (scene) {
  const { min, max } = getBounds(scene)
  const length = max[2] - min[2]
  if (length < 3 || length > 5.2) errors.push(`length ${length.toFixed(2)} m is not car-sized`)
  if (Math.abs(min[1]) > 0.03)
    errors.push(`wheels sit at y = ${min[1].toFixed(2)}, not on the ground`)
} else {
  errors.push('the file has no scene')
}

let triangles = 0
for (const node of root.listNodes()) {
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const corners = primitive.getIndices() ?? primitive.getAttribute('POSITION')
    triangles += (corners?.getCount() ?? 0) / 3
  }
}
const megabytes = statSync(file).size / 1024 ** 2
if (megabytes > MAX_MB) errors.push(`file is ${megabytes.toFixed(1)} MB, limit is ${MAX_MB} MB`)
if (triangles > MAX_TRIANGLES)
  errors.push(`${Math.round(triangles)} triangles, limit is ${MAX_TRIANGLES}`)

console.log(
  `${file}: ${nodes.size} named items, ${clips.size} clips, ` +
    `${Math.round(triangles)} triangles, ${megabytes.toFixed(2)} MB`,
)
for (const text of errors) console.error(`error: ${text}`)
if (errors.length > 0) process.exit(1)
