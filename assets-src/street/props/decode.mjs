/**
 * Unpacks the app's car.glb (meshopt, WebP) into a plain GLB Blender can bake from.
 * Reads apps/web/public/models/car.glb; writes only into out/props/.work.
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dequantize } from '@gltf-transform/functions'
import { MeshoptDecoder } from 'meshoptimizer'

const root = join(import.meta.dirname, '../../..')
const sharp = createRequire(join(root, 'node_modules/.pnpm/node_modules/'))('sharp')
const work = join(root, 'assets-src/street/out/props/.work')

await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(join(root, 'apps/web/public/models/car.glb'))
doc.setLogger(new Logger(Logger.Verbosity.ERROR))

await doc.transform(dequantize())
for (const texture of doc.getRoot().listTextures()) {
  if (texture.getMimeType() !== 'image/webp') continue
  texture.setImage(new Uint8Array(await sharp(texture.getImage()).png().toBuffer()))
  texture.setMimeType('image/png')
}
for (const extension of doc.getRoot().listExtensionsUsed())
  if (
    ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'].includes(
      extension.extensionName,
    )
  )
    extension.dispose()

mkdirSync(work, { recursive: true })
await io.write(join(work, 'car-source.glb'), doc)
