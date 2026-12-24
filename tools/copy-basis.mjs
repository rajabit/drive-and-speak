/** Puts three's KTX2 texture decoder where the browser can fetch it. */
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const web = join(import.meta.dirname, '../apps/web')
const { resolve } = createRequire(join(web, 'package.json'))
const target = join(web, 'public/basis')
mkdirSync(target, { recursive: true })
for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm'])
  copyFileSync(resolve(`three/addons/libs/basis/${file}`), join(target, file))
