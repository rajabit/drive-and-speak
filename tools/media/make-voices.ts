/**
 * Records every line of the lessons to apps/web/public/audio/<line id>.mp3.
 *
 *   tsx tools/media/make-voices.ts [--models <dir>]
 *   tsx tools/media/make-voices.ts --engine stand-in --out <dir>   (try the tool without a model)
 */
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { lines } from '@ds/content'
import { standInEngine } from './voice-engine'
import { kokoroEngine } from './voice-kokoro'
import { makeVoices } from './voices'

const root = join(import.meta.dirname, '../..')
const { values } = parseArgs({
  options: {
    engine: { type: 'string', default: 'kokoro' },
    models: { type: 'string', default: join(root, 'media-src/models') },
    out: { type: 'string' },
  },
})
if (values.engine !== 'kokoro' && values.engine !== 'stand-in')
  throw new Error('--engine is kokoro or stand-in')
// Test tones must never land among the files the app plays.
if (values.engine === 'stand-in' && !values.out)
  throw new Error('Give --out <dir> with the stand-in engine')

const engine = values.engine === 'kokoro' ? await kokoroEngine(values.models) : standInEngine
const all = [...lines.values()]
const result = await makeVoices(all, engine, values.out ?? join(root, 'apps/web/public/audio'))
const characters = all.reduce((sum, line) => sum + line.text.length, 0)
console.log(
  `${all.length} lines, ${characters} characters: ${result.made.length} made, ` +
    `${result.kept.length} unchanged, ${result.removed.length} removed`,
)
if (result.foreign.length > 0)
  console.warn(`left alone (not made by this tool): ${result.foreign.join(', ')}`)
