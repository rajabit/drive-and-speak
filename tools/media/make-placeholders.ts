/**
 * Builds the stand-in 360° pictures from CC0 Poly Haven panoramas.
 * The picture's centre is the car's +Z, so every clip keeps `yawOffset: 0`.
 *
 *   pnpm exec tsx tools/media/make-placeholders.ts
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ffmpeg } from './lib'

const root = join(import.meta.dirname, '../..')
const sourceDir = join(root, 'media-src/polyhaven')
const outDir = join(root, 'apps/web/public/video')
const WIDTH = 4096
const HEIGHT = 2048
const MAX_BYTES = 1.5 * 1024 * 1024

/** clip id → panorama, and where the road ahead is as a fraction of its width. */
const PICTURES: Record<string, [string, number]> = {
  'car-park': ['learner_park', 0.5],
  'plate-check': ['learner_park', 0.3],
  leaving: ['learner_park', 0.75],
  residential: ['urban_street_03', 0.509],
  'turn-left': ['urban_street_02', 0.5],
  'turn-right': ['urban_street_01', 0.59],
  'pull-up-left': ['urban_street_01', 0.835],
  'roundabout-approach': ['urban_street_04', 0.633],
  'roundabout-exit-1': ['urban_street_04', 0.01],
  'roundabout-exit-2': ['urban_street_03', 0.024],
  'roundabout-exit-3': ['urban_street_01', 0.344],
  'lights-left': ['urban_street_02', 0.238],
  'sat-nav-route': ['urban_street_01', 0.344],
  'parallel-park': ['urban_street_03', 0.976],
  'bay-park-reverse': ['rooftop_day', 0.735],
  'bay-park-forward': ['rooftop_day', 0.1],
  'pull-up-right': ['urban_street_02', 0.79],
}

async function source(name: string) {
  const file = join(sourceDir, `${name}.jpg`)
  if (existsSync(file)) return file
  const url = `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${name}.jpg`
  const response = await fetch(url, { headers: { 'User-Agent': 'media-tool' } })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  writeFileSync(file, new Uint8Array(await response.arrayBuffer()))
  return file
}

mkdirSync(sourceDir, { recursive: true })
mkdirSync(outDir, { recursive: true })
let total = 0
for (const [clip, [name, ahead]] of Object.entries(PICTURES)) {
  // Turn the panorama so the chosen direction lands in the middle.
  const shift = (Math.round((((ahead - 0.5 + 1) % 1) * WIDTH) / 2) * 2) % WIDTH
  const scale = `scale=${WIDTH}:${HEIGHT}:flags=lanczos`
  const filter = shift
    ? `[0:v]${scale},split[a][b];[a]crop=${WIDTH - shift}:${HEIGHT}:${shift}:0[r];` +
      `[b]crop=${shift}:${HEIGHT}:0:0[l];[r][l]hstack[v]`
    : `[0:v]${scale}[v]`
  const input = await source(name)
  const output = join(outDir, `${clip}.webp`)
  let size = Number.POSITIVE_INFINITY
  for (let quality = 80; size > MAX_BYTES && quality >= 40; quality -= 8) {
    await ffmpeg(
      ['-i', input, '-filter_complex', filter, '-map', '[v]', '-frames:v', '1'].concat([
        '-c:v',
        'libwebp',
        '-quality',
        String(quality),
        '-compression_level',
        '6',
        output,
      ]),
    )
    size = statSync(output).size
  }
  total += size
  console.log(`${clip}: ${name}, ${(size / 1024).toFixed(0)} kB`)
}
console.log(`total ${(total / 1024 / 1024).toFixed(1)} MB`)
