/**
 * Stage 6: packs a section for the app, `street` or `crossroads`. Geometry, props and repeating
 * pictures go into models/street.glb; light maps and sky are loose files, because glTF has no place
 * for them. models/crossroads.glb has no pictures: the app uses the street's, by name of material.
 */
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Document, Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { meshopt, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

const root = join(import.meta.dirname, '../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
sharp.concurrency(8)
const out = join(import.meta.dirname, 'out')
const section = process.env.SECTION ?? 'street'
const first = section === 'street'
const work = join(out, section)
const loose = join(root, 'apps/web/public/street')
mkdirSync(loose, { recursive: true })
await MeshoptEncoder.ready

const { meshes } = JSON.parse(readFileSync(join(work, 'mesh.json'), 'utf8'))
const bin = readFileSync(join(work, 'mesh.bin'))
const doc = new Document()
doc.setLogger(new Logger(Logger.Verbosity.ERROR))
doc.getRoot().getAsset().copyright =
  'Drive & Speak. Textures from ambientCG (CC0); see docs/asset-licences.md'
if (first) doc.createExtension(EXTTextureWebP).setRequired(true)
const buffer = doc.createBuffer()
const scene = doc.createScene(section)

const take = (Type, at, count) =>
  new Type(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + count * 4))
const accessor = (type, array) =>
  doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)

/** Quality for each; fine grain needs more, plain plaster hardly any. */
const QUALITY = { road: 78, brick: 80, paving: 82, openings: 88, decals: 86, plain: 70, fence: 72 }
/** The app multiplies vertex colours by this again. */
const COLOUR_MAX = 4
const materials = new Map()
async function material(name) {
  if (!first && !materials.has(name)) materials.set(name, doc.createMaterial(name))
  if (!materials.has(name)) {
    const colour = sharp(join(out, `tiles/${name}.png`))
    const alpha = join(out, `tiles/${name}-alpha.png`)
    if (existsSync(alpha)) colour.joinChannel(await sharp(alpha).extractChannel(0).png().toBuffer())
    const image = await colour
      .webp({
        exact: true,
        quality: QUALITY[name] ?? 76,
        alphaQuality: 90,
        effort: 6,
        smartSubsample: true,
      })
      .toBuffer()
    const texture = doc.createTexture(name).setMimeType('image/webp').setImage(image)
    const made = doc.createMaterial(name).setBaseColorTexture(texture).setMetallicFactor(0)
    if (name === 'decals') made.setAlphaMode('BLEND')
    if (name === 'leaves') made.setAlphaMode('MASK').setDoubleSided(true)
    materials.set(name, made)
  }
  return materials.get(name)
}

for (const m of meshes) {
  const p = doc
    .createPrimitive()
    .setMaterial(await material(m.material))
    .setAttribute('POSITION', accessor('VEC3', take(Float32Array, m.position, m.vertices * 3)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', take(Float32Array, m.uv, m.vertices * 2)))
    .setIndices(accessor('SCALAR', take(Uint32Array, m.index, m.indices)))
  // Sixteen bits: eight would band in the deep shade, where most of these colours are
  // Props carry their own light, so they need no light map but a fourth value, their shine
  const own = m.light === undefined
  const each = own ? 4 : 3
  const colour = take(Float32Array, m.colour, m.vertices * each)
  const short = Uint16Array.from(colour, (c, i) =>
    Math.round(Math.min(1, i % each === 3 ? c : c / COLOUR_MAX) * 65535),
  )
  p.setAttribute('COLOR_0', accessor(own ? 'VEC4' : 'VEC3', short).setNormalized(true))
  if (!own)
    p.setAttribute('TEXCOORD_1', accessor('VEC2', take(Float32Array, m.light, m.vertices * 2)))
  if (m.normal !== undefined)
    p.setAttribute('NORMAL', accessor('VEC3', take(Float32Array, m.normal, m.vertices * 3)))
  const name = `${m.chunk}__${m.material}`
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)))
}

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
await doc.transform(
  weld(),
  // One grid for the whole section, or neighbouring stretches would be rounded apart and leave cracks
  meshopt({
    encoder: MeshoptEncoder,
    level: 'medium',
    quantizationVolume: 'scene',
    quantizePosition: 16,
    quantizeTexcoord: 16,
    quantizeColor: 16,
    quantizeNormal: 12,
  }),
)
const target = join(root, `apps/web/public/models/${section}.glb`)
await io.write(target, doc)

const picture = (from, to, options, change = (i) => i) =>
  change(sharp(from).removeAlpha())
    .webp({ effort: 6, smartSubsample: true, ...options })
    .toFile(join(loose, to))
const light = first ? 'light' : section
for (const page of ['ground', 'walls'])
  await picture(join(work, `light-${page}.png`), `${light}-${page}.webp`, { quality: 86 })
if (first) {
  const sky = join(out, 'sky-visible.png')
  const around = join(out, 'around.png')
  await picture(sky, 'sky.webp', { quality: 90 }, (i) => i.resize(3072, 768))
  // Before the first panorama is taken, the sky alone will do
  if (!existsSync(around))
    await sharp(sky).resize(1024, 256).extend({ bottom: 256, background: '#5a5956' }).toFile(around)
  await picture(around, 'around.webp', { quality: 88 })
}

let total = 0
const pictures = [`${light}-ground`, `${light}-walls`, ...(first ? ['sky', 'around'] : [])]
for (const f of [target, ...pictures.map((n) => join(loose, `${n}.webp`))]) {
  total += statSync(f).size
  console.log((statSync(f).size / 1e6).toFixed(2), 'MB', f.split('/').at(-1))
}
console.log((total / 1e6).toFixed(2), 'MB in all')
