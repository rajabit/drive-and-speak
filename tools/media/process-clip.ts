/**
 * Turns an original 360° (equirectangular) recording into the app's files:
 * <id>.4k.mp4 (H.264 for phones), <id>.6k.mp4 (HEVC for desktops), <id>.webp,
 * plus check-NN.jpg contact sheets that a person must look through.
 *
 *   tsx tools/media/process-clip.ts <clip id> <original> --models <dir> [--start 3] [--end 63]
 *        [--boxes extra.json] [--still-at 1] [--no-blur]
 *
 * Results go to media-src/out/<clip id>/. After the check, copy them into the app:
 *
 *   tsx tools/media/process-clip.ts publish <clip id>
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { clips } from '@ds/content'
import { type Box, blurFrame, boxesForFrame, type ManualBox } from './blur'
import { ffmpeg, run } from './lib'

const root = join(import.meta.dirname, '../..')
const FPS = 30
const WIDTH = 5760
const HEIGHT = 2880
const MODEL_FILES = ['ego_blur_face_gen1.jit', 'ego_blur_lp_gen1.jit'] as const

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    models: { type: 'string' },
    boxes: { type: 'string' },
    start: { type: 'string', default: '0' },
    end: { type: 'string' },
    'still-at': { type: 'string', default: '0' },
    every: { type: 'string', default: '1' },
    out: { type: 'string', default: join(root, 'media-src/out') },
    python: { type: 'string', default: 'python3' },
    'no-blur': { type: 'boolean', default: false },
    software: { type: 'boolean', default: false },
  },
})

const outputs = (id: string) => [`${id}.4k.mp4`, `${id}.6k.mp4`, `${id}.webp`]

function checkClip(id: string | undefined): string {
  if (!id || !clips.has(id)) throw new Error(`Give a clip id from clips.json, not "${id}"`)
  return id
}

function publish(id: string) {
  const target = join(root, 'apps/web/public/video')
  for (const file of outputs(id)) {
    copyFileSync(join(values.out, id, file), join(target, file))
    console.log(`copied ${file}`)
  }
  console.log(`Now set "${id}" in clips.json to "kind": "video", "placeholder": false.`)
}

async function probe(file: string) {
  const json = await run('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0'],
    ...['-show_entries', 'stream=width,height:format=duration', '-of', 'json', file],
  ])
  const data = JSON.parse(json)
  const stream = data.streams?.[0]
  if (!stream) throw new Error(`${file} has no picture`)
  return { width: stream.width, height: stream.height, duration: Number(data.format.duration) }
}

/** Being built into ffmpeg does not mean the graphics card is there, so try it. */
async function hasNvenc() {
  try {
    await ffmpeg([
      ...['-f', 'lavfi', '-i', 'color=s=256x256:d=0.1'],
      ...['-c:v', 'hevc_nvenc', '-f', 'null', '-'],
    ])
    return true
  } catch {
    return false
  }
}

function encoderArgs(nvenc: boolean, phone: string, desktop: string) {
  // Keyframes every two seconds so looping and seeking stay quick.
  const common = ['-pix_fmt', 'yuv420p', '-g', String(FPS * 2), '-an', '-movflags', '+faststart']
  const h264 = nvenc
    ? ['h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '24', '-b:v', '0']
    : ['libx264', '-preset', 'slow', '-crf', '23']
  const hevc = nvenc
    ? ['hevc_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '26', '-b:v', '0']
    : ['libx265', '-preset', 'medium', '-crf', '24', '-x265-params', 'log-level=error']
  return [
    ...['-filter_complex', '[0:v]split=2[big][b];[b]scale=4096:2048:flags=lanczos[small]'],
    ...['-map', '[small]', '-c:v', ...h264, '-profile:v', 'high', '-level:v', '5.1'],
    ...['-maxrate', '16M', '-bufsize', '32M', ...common, phone],
    // hvc1 is the tag Safari will play.
    ...['-map', '[big]', '-c:v', ...hevc, '-tag:v', 'hvc1'],
    ...['-maxrate', '30M', '-bufsize', '60M', ...common, desktop],
  ]
}

/** Decodes, blurs each frame in memory, and feeds both encoders. */
async function transcode(
  input: string,
  trim: string[],
  encode: string[],
  boxesAt: (frame: number) => Box[],
) {
  const quiet = ['-hide_banner', '-loglevel', 'error']
  const raw = ['-f', 'rawvideo', '-pix_fmt', 'yuv420p']
  const decoder = spawn(
    'ffmpeg',
    [
      ...quiet,
      '-nostdin',
      ...trim,
      ...['-i', input, '-vf', `fps=${FPS},scale=${WIDTH}:${HEIGHT}:flags=lanczos`, ...raw, '-'],
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const encoder = spawn(
    'ffmpeg',
    [...quiet, '-y', ...raw, '-s', `${WIDTH}x${HEIGHT}`, '-r', String(FPS), '-i', '-', ...encode],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const finished = [decoder, encoder].map((child) => once(child, 'close'))

  const frame = Buffer.alloc((WIDTH * HEIGHT * 3) / 2)
  let filled = 0
  let count = 0
  for await (const chunk of decoder.stdout as AsyncIterable<Buffer>) {
    for (let at = 0; at < chunk.length; ) {
      const taken = chunk.copy(frame, filled, at)
      filled += taken
      at += taken
      if (filled < frame.length) continue
      blurFrame(frame, WIDTH, HEIGHT, boxesAt(count++))
      filled = 0
      // Waits until the frame has left our buffer, which is reused for the next one.
      await new Promise<void>((resolve, reject) =>
        encoder.stdin.write(frame, (error) => (error ? reject(error) : resolve())),
      )
    }
  }
  encoder.stdin.end()
  const codes = (await Promise.all(finished)).map(([code]) => code)
  if (codes.some((code) => code !== 0) || count === 0)
    throw new Error(`ffmpeg failed (decoder ${codes[0]}, encoder ${codes[1]}, ${count} frames)`)
  return count
}

/** Four directions for every sampled moment, big enough to spot a face that was missed. */
async function contactSheets(video: string, dir: string, seconds: number, every: number) {
  const temp = mkdtempSync(join(tmpdir(), 'sheet-'))
  const rows: string[] = []
  const view = (yaw: number) =>
    `v360=input=e:output=flat:yaw=${yaw}:pitch=-10:h_fov=100:v_fov=84:w=960:h=720`
  for (let time = 0; time < seconds; time += every) {
    const row = join(temp, `${rows.length}.png`)
    const filter =
      `[0:v]split=4[a][b][c][d];[a]${view(0)}[f];[b]${view(90)}[r];` +
      `[c]${view(180)}[k];[d]${view(-90)}[l];[f][r][k][l]hstack=4,` +
      `drawtext=text='${time.toFixed(1)} s':fontsize=36:fontcolor=yellow:box=1:boxcolor=black:x=8:y=8`
    await ffmpeg([
      '-ss',
      String(time),
      '-i',
      video,
      '-filter_complex',
      filter,
      '-frames:v',
      '1',
      row,
    ])
    rows.push(row)
  }
  const pages: string[] = []
  for (let i = 0; i < rows.length; i += 4) {
    const page = join(dir, `check-${String(pages.length + 1).padStart(2, '0')}.jpg`)
    const group = rows.slice(i, i + 4)
    const stack = group.length > 1 ? ['-filter_complex', `vstack=${group.length}`] : []
    await ffmpeg([...group.flatMap((row) => ['-i', row]), ...stack, '-q:v', '3', page])
    pages.push(page)
  }
  rmSync(temp, { recursive: true })
  return pages
}

async function process_(id: string, input: string) {
  const source = await probe(input)
  if (source.width !== source.height * 2)
    throw new Error(`Not an equirectangular file: ${source.width}×${source.height} is not 2:1`)
  const start = Number(values.start)
  const end = values.end === undefined ? source.duration : Number(values.end)
  if (!(start >= 0 && end > start && end <= source.duration + 0.05))
    throw new Error(`Trim ${start}–${end} s does not fit a ${source.duration} s clip`)
  const trim = ['-ss', String(start), '-t', String(end - start)]

  const dir = join(values.out, id)
  mkdirSync(dir, { recursive: true })

  let detected: Box[][] = []
  if (!values['no-blur']) {
    const models = values.models ?? ''
    const missing = MODEL_FILES.filter((file) => !existsSync(join(models, file)))
    if (missing.length > 0)
      throw new Error(
        `Missing blur models: ${missing.join(', ')}. Give --models <dir>, or --no-blur ` +
          'for footage with no faces or plates.',
      )
    const found = join(dir, 'detections.json')
    console.log('Looking for faces and number plates…')
    const child = spawn(
      values.python,
      [
        join(import.meta.dirname, 'detect.py'),
        input,
        found,
        ...['--start', String(start), '--duration', String(end - start), '--fps', String(FPS)],
        ...['--face', join(models, MODEL_FILES[0]), '--plate', join(models, MODEL_FILES[1])],
      ],
      { stdio: 'inherit' },
    )
    const [code] = await once(child, 'close')
    if (code !== 0) throw new Error('Detection failed; nothing was encoded.')
    detected = JSON.parse(readFileSync(found, 'utf8')).frames
  } else console.warn('WARNING: not blurring. Publish only if nobody and no plate is visible.')

  const manual: ManualBox[] = values.boxes ? JSON.parse(readFileSync(values.boxes, 'utf8')) : []
  const [phone, desktop, still] = outputs(id).map((file) => join(dir, file)) as [
    string,
    string,
    string,
  ]
  const nvenc = !values.software && (await hasNvenc())
  console.log(`Encoding with ${nvenc ? 'NVENC' : 'software encoders'}…`)
  const frames = await transcode(input, trim, encoderArgs(nvenc, phone, desktop), (frame) =>
    boxesForFrame(detected, manual, frame, FPS),
  )

  // The still comes from the finished video, so it is blurred too.
  await ffmpeg([
    ...['-ss', values['still-at'], '-i', phone, '-frames:v', '1'],
    ...['-c:v', 'libwebp', '-quality', '75', still],
  ])
  const pages = await contactSheets(phone, dir, frames / FPS, Number(values.every))

  for (const file of [phone, desktop, still])
    console.log(`${file}  ${(statSync(file).size / 1024 / 1024).toFixed(1)} MB`)
  if (!values['no-blur']) {
    const empty = detected.filter((boxes) => boxes.length === 0).length
    console.log(`${detected.flat().length} detections; ${empty} of ${frames} frames had none`)
  }
  console.log(`Now look through every one of the ${pages.length} check-NN.jpg sheets in ${dir}.`)
}

const [first, second] = positionals
if (first === 'publish') publish(checkClip(second))
else {
  if (!second) throw new Error('Usage: process-clip.ts <clip id> <original file> [options]')
  await process_(checkClip(first), second)
}
