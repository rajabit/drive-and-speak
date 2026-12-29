/**
 * Turns a prop's meshes and pictures (out/props/.work/<name>) into out/props/<name>.glb.
 * Geometry stays uncompressed. Pictures with see-through texels stay PNG, the rest become JPEG.
 */
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'

const root = join(import.meta.dirname, '../../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
sharp.concurrency(4)
const out = join(root, 'assets-src/street/out/props')

for (const name of process.argv.slice(2)) await pack(name)

async function pack(name) {
  const dir = join(out, '.work', name)
  const model = JSON.parse(readFileSync(join(dir, 'model.json'), 'utf8'))
  const bin = readFileSync(join(dir, 'mesh.bin'))
  const doc = new Document()
  doc.getRoot().getAsset().copyright = 'Drive & Speak. Textures from ambientCG (CC0).'
  const buffer = doc.createBuffer()
  const textures = new Map()

  async function texture(path, lossless) {
    if (!textures.has(path)) {
      const image = sharp(path)
      const meta = await image.metadata()
      const see = meta.channels === 4 && (await sharp(path).stats()).channels[3].min < 250
      const bytes = see
        ? // a palette is a third of the size and leaves look the same through it
          await image.png({ palette: true, quality: 92, effort: 8, compressionLevel: 9 }).toBuffer()
        : await image
            .removeAlpha()
            .jpeg({ quality: lossless ? 95 : 90, chromaSubsampling: lossless ? '4:4:4' : '4:2:0' })
            .toBuffer()
      textures.set(
        path,
        doc
          .createTexture(path.split('/').at(-1).replace('.png', ''))
          .setMimeType(see ? 'image/png' : 'image/jpeg')
          .setImage(new Uint8Array(bytes)),
      )
    }
    return textures.get(path)
  }

  const materials = {}
  for (const [key, s] of Object.entries(model.materials)) {
    const m = doc
      .createMaterial(key)
      .setMetallicFactor(s.metallic ?? 0)
      .setRoughnessFactor(s.roughness ?? 0.8)
      .setDoubleSided(Boolean(s.double_sided))
    if (s.color) m.setBaseColorFactor(s.color.length === 4 ? s.color : [...s.color, 1])
    if (s.map) m.setBaseColorTexture(await texture(s.map))
    if (s.normal_map) m.setNormalTexture(await texture(s.normal_map, true))
    if (s.normal_scale) m.setNormalScale(s.normal_scale)
    if (s.mr_map) m.setMetallicRoughnessTexture(await texture(s.mr_map, true))
    if (s.mask) m.setAlphaMode('MASK').setAlphaCutoff(s.mask)
    if (s.blend) m.setAlphaMode('BLEND')
    if (s.emissive) m.setEmissiveFactor(s.emissive)
    if (s.emissive_map) m.setEmissiveTexture(await texture(s.emissive_map))
    if (s.clearcoat) {
      const coat = doc.createExtension(KHRMaterialsClearcoat)
      m.setExtension(
        'KHR_materials_clearcoat',
        coat.createClearcoat().setClearcoatFactor(s.clearcoat).setClearcoatRoughnessFactor(0.05),
      )
    }
    materials[key] = m
  }

  const mesh = doc.createMesh(name)
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  const floats = (at, n) =>
    new Float32Array(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * 4))
  for (const p of model.primitives) {
    const indices = new Uint32Array(
      bin.buffer.slice(bin.byteOffset + p.index, bin.byteOffset + p.index + p.indices * 4),
    )
    const primitive = doc
      .createPrimitive()
      .setMaterial(materials[p.material])
      .setAttribute('POSITION', accessor('VEC3', floats(p.position, p.vertices * 3)))
      .setAttribute('NORMAL', accessor('VEC3', floats(p.normal, p.vertices * 3)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', floats(p.uv, p.vertices * 2)))
      .setIndices(accessor('SCALAR', p.vertices < 65535 ? new Uint16Array(indices) : indices))
    if (p.color !== undefined)
      primitive.setAttribute('COLOR_0', accessor('VEC3', floats(p.color, p.vertices * 3)))
    mesh.addPrimitive(primitive)
  }
  doc.createScene(name).addChild(doc.createNode(name).setMesh(mesh))
  const target = join(out, `${name}.glb`)
  await new NodeIO().registerExtensions([KHRMaterialsClearcoat]).write(target, doc)
  const triangles = model.primitives.reduce((n, p) => n + p.indices / 3, 0)
  console.log(
    `${name}.glb ${(statSync(target).size / 1024).toFixed(0)} KB, ${triangles} triangles, ` +
      `materials: ${Object.keys(materials).join(', ')}`,
  )
}
