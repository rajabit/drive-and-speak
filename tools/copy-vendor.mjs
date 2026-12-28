/** Puts files that the browser fetches by themselves, outside the app's own code, where it can find them. */
import { copyFileSync, cpSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const web = join(import.meta.dirname, '../apps/web')
const { resolve } = createRequire(join(web, 'package.json'))

// three's KTX2 texture decoder.
const basis = join(web, 'public/basis')
mkdirSync(basis, { recursive: true })
for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm'])
  copyFileSync(resolve(`three/addons/libs/basis/${file}`), join(basis, file))

// AR on iPhones. All of it and unchanged, with its licence, because the licence asks for that.
cpSync(join(dirname(resolve('@8thwall/engine-binary')), 'dist'), join(web, 'public/8thwall'), {
  recursive: true,
})
