/**
 * Turns out/raw.glb into the car the app loads: real materials, movements, fewer triangles where
 * they do not show, compressed geometry and textures.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core'
import {
  ALL_EXTENSIONS,
  KHRMaterialsClearcoat,
  KHRMaterialsSheen,
} from '@gltf-transform/extensions'
import { dedup, joinPrimitives, meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
const work = join(import.meta.dirname, 'out')
const target = process.argv[2] ?? join(root, 'apps/web/public/models/car.glb')

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(join(work, 'raw.glb'))
doc.setLogger(new Logger(Logger.Verbosity.ERROR))
const gltf = doc.getRoot()
gltf.getAsset().copyright = 'Drive & Speak. Original work; see docs/asset-licences.md'
const buffer = gltf.listBuffers()[0]
const clearcoat = doc.createExtension(KHRMaterialsClearcoat)
const sheen = doc.createExtension(KHRMaterialsSheen)

// ------------------------------------------------------------------ textures
const made = new Map()
/** `size` shrinks; `lossless` for data maps with hard edges. */
async function texture(name, { size, quality = 88, lossless = false, change } = {}) {
  if (!made.has(name)) {
    let image = sharp(join(work, `textures/${name}.png`)).removeAlpha()
    if (change) image = change(image)
    if (size) image = image.resize(size, size)
    const bytes = await image
      .webp(lossless ? { lossless: true } : { quality, effort: 6, smartSubsample: true })
      .toBuffer()
    made.set(name, doc.createTexture(name).setMimeType('image/webp').setImage(bytes))
  }
  return made.get(name)
}
// WebP textures need their extension declared
const { EXTTextureWebP } = await import('@gltf-transform/extensions')
doc.createExtension(EXTTextureWebP).setRequired(true)

/** Lifts the deep shade: a phone screen in daylight cannot show a pitch-black footwell. */
const shadeCurve = Buffer.from(
  Array.from({ length: 256 }, (_, i) =>
    Math.round(255 * Math.min(1, 0.5 + 0.6 * (i / 255) ** 0.5)),
  ),
)
const shade = await (async () => {
  const { data, info } = await sharp(join(work, 'textures/shade.png'))
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i++) data[i] = shadeCurve[data[i]]
  const bytes = await sharp(data, { raw: info })
    .toColourspace('srgb')
    .webp({ quality: 82, effort: 6 })
    .toBuffer()
  return doc.createTexture('shade').setMimeType('image/webp').setImage(bytes)
})()

// ------------------------------------------------------------------ materials
const linear = (hex) =>
  [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
// The app lights a lamp at four times this, and tone mapping pales what is too bright: keep red and amber deep
const LAMPS = {
  white: '#fff4e2',
  amber: '#864d00',
  red: '#820008',
  'tell-blue': '#3d8bff',
  'tell-amber': '#ffb000',
  'tell-green': '#2bff6a',
}
/** Which vertex data each material uses; the rest is dropped. */
const wants = {}

for (const m of gltf.listMaterials()) {
  const name = m.getName()
  m.setDoubleSided(true)
  let uses = { uv: true, colour: false, shade: true }
  if (name === 'paint') {
    m.setBaseColorFactor([...linear('#930b14'), 1])
      .setMetallicFactor(0.42)
      .setRoughnessFactor(0.36)
    m.setNormalTexture(await texture('paint-normal', { quality: 92 })).setNormalScale(0.35)
    m.setExtension(
      'KHR_materials_clearcoat',
      clearcoat.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.025),
    )
    uses.colour = true
  } else if (name === 'glass') {
    m.setAlphaMode('BLEND').setMetallicFactor(0).setRoughnessFactor(0.03)
    uses = { uv: false, colour: true, shade: false }
  } else if (name === 'mirror') {
    // On its own, so the driving test can make it reflect the street.
    m.setBaseColorFactor([...linear('#f4f6f8'), 1])
      .setMetallicFactor(1)
      .setRoughnessFactor(0.015)
    uses = { uv: false, colour: false, shade: false }
  } else if (name === 'plastic') {
    uses.colour = true // merged into the atlas below
  } else if (name === 'fabric') {
    m.setBaseColorTexture(await texture('fabric-colour'))
      .setNormalTexture(await texture('fabric-normal', { quality: 90 }))
      .setNormalScale(0.8)
    m.setMetallicFactor(0).setRoughnessFactor(0.92)
    m.setExtension(
      'KHR_materials_sheen',
      sheen.createSheen().setSheenColorFactor([0.09, 0.09, 0.1]).setSheenRoughnessFactor(0.55),
    )
    uses.colour = true
  } else if (name === 'felt') {
    m.setBaseColorTexture(await texture('felt-colour'))
      .setNormalTexture(await texture('felt-normal', { quality: 88 }))
      .setNormalScale(0.4)
    m.setMetallicFactor(0).setRoughnessFactor(0.96)
    uses.colour = true
  } else if (name === 'cast') {
    m.setBaseColorTexture(await texture('cast-colour'))
      .setNormalTexture(await texture('cast-normal', { quality: 88 }))
      .setNormalScale(0.5)
    m.setMetallicRoughnessTexture(await texture('cast-orm'))
      .setMetallicFactor(1)
      .setRoughnessFactor(1)
    uses.colour = true
  } else if (name === 'rubber') {
    m.setBaseColorTexture(await texture('tyre-colour')).setNormalTexture(
      await texture('tyre-normal', { quality: 92 }),
    )
    m.setBaseColorFactor([0.034, 0.034, 0.036, 1]).setMetallicFactor(0).setRoughnessFactor(0.82)
  } else {
    m.setBaseColorTexture(await texture('atlas-colour', { quality: 90 }))
    m.setMetallicRoughnessTexture(await texture('atlas-orm', { size: 1024, lossless: true }))
      .setMetallicFactor(1)
      .setRoughnessFactor(1)
    const lamp = LAMPS[name.replace('lamp-', '')]
    if (lamp) {
      m.setEmissiveFactor(linear(lamp))
      if (name.includes('tell')) m.setEmissiveTexture(await texture('atlas-glow'))
      uses.shade = false
    } else if (name === 'atlas') {
      m.setEmissiveTexture(await texture('atlas-glow')).setEmissiveFactor([1, 1, 1])
      m.setNormalTexture(await texture('plastic-normal', { quality: 90 })).setNormalScale(0.55)
      m.getNormalTextureInfo().setTexCoord(2)
      uses.colour = true
    } else throw new Error(`unknown material ${name}`)
  }
  if (uses.shade) {
    m.setOcclusionTexture(shade)
    m.getOcclusionTextureInfo().setTexCoord(1)
  }
  wants[name] = uses
}

// ------------------------------------------------------------------ geometry
const accessorOf = (array, type) =>
  doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
await doc.transform(weld())
let before = 0
let after = 0
for (const mesh of gltf.listMeshes())
  for (const p of mesh.listPrimitives()) {
    const uses = wants[p.getMaterial().getName()]
    if (!uses.colour) p.setAttribute('COLOR_0', null)
    if (!uses.shade) p.setAttribute('TEXCOORD_1', null)
    if (!uses.uv) p.setAttribute('TEXCOORD_0', null)
    before += p.getIndices().getCount() / 3
    if (!p.listTargets().length && p.getMaterial().getName() !== 'rubber')
      simplify(p, mesh.getName())
    after += p.getIndices().getCount() / 3
  }

/** Drops triangles whose removal moves the surface less than about half a millimetre. */
function simplify(p, name) {
  const position = p.getAttribute('POSITION')
  const count = position.getCount()
  const columns = [[p.getAttribute('NORMAL'), p.getMaterial().getName() === 'paint' ? 0.9 : 0.35]]
  const material = p.getMaterial().getName()
  if (p.getAttribute('TEXCOORD_0'))
    columns.push([p.getAttribute('TEXCOORD_0'), /atlas|lamp/.test(material) ? 60 : 0.02])
  if (p.getAttribute('COLOR_0')) columns.push([p.getAttribute('COLOR_0'), 0.6])
  const stride = columns.reduce((n, [a]) => n + a.getElementSize(), 0)
  const data = new Float32Array(count * stride)
  const weights = []
  let at = 0
  for (const [a, w] of columns) {
    const size = a.getElementSize()
    const value = []
    for (let i = 0; i < count; i++) {
      a.getElement(i, value)
      for (let k = 0; k < size; k++) data[i * stride + at + k] = value[k]
    }
    for (let k = 0; k < size; k++) weights.push(w)
    at += size
  }
  const close = /engine|bay|cabin|wheel|shell/.test(name)
  const indices = new Uint32Array(p.getIndices().getArray())
  const goal = Math.floor((indices.length * 0.35) / 3) * 3
  const [slim] = MeshoptSimplifier.simplifyWithAttributes(
    indices,
    new Float32Array(position.getArray()),
    3,
    data,
    stride,
    weights,
    null,
    goal,
    close ? 0.0012 : 0.0006,
    ['ErrorAbsolute'],
  )
  p.setIndices(accessorOf(slim, 'SCALAR'))
}

// Moulded plastic and the atlas become one material, so most parts cost one draw call: the grain sits
// on a third set of coordinates, which stands still (no grain) on everything that is not plastic.
const atlas = gltf.listMaterials().find((m) => m.getName() === 'atlas')
const [mouldedU, mouldedV] = JSON.parse(
  readFileSync(join(work, 'textures/atlas.json'), 'utf8'),
).moulded
const fill = (count, value) =>
  new Float32Array(count * value.length).map((_, i) => value[i % value.length])
for (const mesh of gltf.listMeshes()) {
  const merged = []
  for (const p of mesh.listPrimitives()) {
    const name = p.getMaterial().getName()
    if (name !== 'atlas' && name !== 'plastic') continue
    const count = p.getAttribute('POSITION').getCount()
    const colour = fill(count, [1, 1, 1])
    if (name === 'plastic') {
      const from = p.getAttribute('COLOR_0')
      for (let i = 0; i < count; i++) colour.set(from.getElement(i, []).slice(0, 3), i * 3)
    }
    p.setAttribute('COLOR_0', accessorOf(colour, 'VEC3'))
    p.setAttribute(
      'TEXCOORD_2',
      name === 'plastic' ? p.getAttribute('TEXCOORD_0') : accessorOf(fill(count, [0, 0]), 'VEC2'),
    )
    if (name === 'plastic')
      p.setAttribute('TEXCOORD_0', accessorOf(fill(count, [mouldedU, 1 - mouldedV]), 'VEC2'))
    p.setMaterial(atlas)
    merged.push(p)
  }
  if (merged.length < 2) continue
  // same layout, or they will not join
  for (const p of merged)
    for (const semantic of p.listSemantics()) {
      const a = p.getAttribute(semantic)
      p.setAttribute(semantic, accessorOf(new Float32Array(a.getArray()), a.getType()))
    }
  for (const p of merged)
    p.setIndices(accessorOf(new Uint32Array(p.getIndices().getArray()), 'SCALAR'))
  mesh.addPrimitive(joinPrimitives(merged))
  for (const p of merged) p.dispose()
}

// ------------------------------------------------------------------ movements
const nodes = new Map(gltf.listNodes().map((n) => [n.getName(), n]))
for (const [name, channels] of Object.entries(
  JSON.parse(readFileSync(join(work, 'anim.json'), 'utf8')),
)) {
  const clip = doc.createAnimation(name)
  for (const { node, path, times, values } of channels) {
    if (!nodes.has(node)) throw new Error(`${name} moves ${node}, which is not in the file`)
    const sampler = doc
      .createAnimationSampler()
      .setInput(accessorOf(new Float32Array(times), 'SCALAR'))
      .setOutput(
        accessorOf(
          new Float32Array(values.flat()),
          { rotation: 'VEC4', translation: 'VEC3', weights: 'SCALAR' }[path],
        ),
      )
    clip
      .addSampler(sampler)
      .addChannel(
        doc
          .createAnimationChannel()
          .setTargetNode(nodes.get(node))
          .setTargetPath(path)
          .setSampler(sampler),
      )
  }
}

await doc.transform(
  dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE, PropertyType.MATERIAL] }),
  prune({ keepLeaves: true, keepAttributes: false }),
  meshopt({
    encoder: MeshoptEncoder,
    level: 'medium',
    quantizePosition: 14,
    quantizeNormal: 12,
    quantizeTexcoord: 14,
    quantizeColor: 8,
  }),
)
await io.write(target, doc)

let calls = 0
let drawn = 0
for (const n of gltf.listNodes())
  for (const p of n.getMesh()?.listPrimitives() ?? []) {
    calls++
    drawn += p.getIndices().getCount() / 3
  }
const heavy = gltf
  .listTextures()
  .map((t) => `${t.getName()} ${Math.round(t.getImage().byteLength / 1024)}k`)
console.log(
  `triangles in meshes ${Math.round(before)} -> ${Math.round(after)}; drawn ${Math.round(drawn)} in ${calls} draw calls`,
)
console.log(`textures: ${heavy.join(', ')}`)
