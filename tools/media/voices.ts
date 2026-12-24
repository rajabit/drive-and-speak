import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Line } from '@ds/contracts'
import { ffmpeg, run } from './lib'
import type { Sound, VoiceEngine } from './voice-engine'

/** Loudness every line is brought to, and the ceiling its peaks stay under. */
export const TARGET_LUFS = -18
const PEAK = 10 ** (-1.5 / 20)
/** Raise this when the processing below changes, so every file is made again. */
const PROCESSING = 1
const MANIFEST = 'manifest.json'

/** What this tool made: the only files it will ever overwrite or delete. */
type Manifest = Record<string, { from: string; file: string }>

/** The text as the voice should read it: some spellings mislead it, some are not for reading out. */
export function speakable(text: string): string {
  return (
    text
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      // Without these the voice says "DEM-ister", and "use" and "close" as in "of use" and "close by".
      // The lessons only have the verbs.
      .replace(/\bdemist/gi, 'dee-mist')
      .replace(/\buse\b/gi, 'yooz')
      .replace(/\bclose the\b/gi, 'cloze the')
      .replace(/\(s\)/g, 's')
      .replace(/\b([a-z]+)\/([a-z]+)\b/gi, '$1 or $2')
      .replace(/\s*[–—]\s*/g, ', ')
      .replace(/…/g, '...')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')

/** Trims the silence, evens the loudness and writes a mono MP3. */
async function encode({ samples, sampleRate }: Sound, output: string, temp: string) {
  const raw = join(temp, 'raw')
  const trimmed = join(temp, 'trimmed.wav')
  writeFileSync(raw, new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength))
  const trim = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05'
  await ffmpeg([
    ...['-f', 'f32le', '-ar', String(sampleRate), '-ac', '1', '-i', raw],
    ...['-af', `${trim},areverse,${trim},areverse`, '-c:a', 'pcm_f32le', trimmed],
  ])
  // Loudness cannot be measured on a single short word, so it is measured on a few repeats.
  const report = await run(
    'ffmpeg',
    [
      ...['-hide_banner', '-nostdin', '-nostats', '-stream_loop', '-1', '-i', trimmed],
      ...['-t', '6', '-af', 'ebur128=framelog=verbose', '-f', 'null', '-'],
    ],
    'err',
  )
  const measured = Number(report.match(/I:\s*(-?[\d.]+) LUFS\s*\n\s*Threshold/)?.[1])
  if (!Number.isFinite(measured) || measured <= -70) throw new Error('The voice made no sound')
  await ffmpeg([
    ...['-i', trimmed, '-af'],
    `volume=${(TARGET_LUFS - measured).toFixed(2)}dB,alimiter=limit=${PEAK}:level=false`,
    ...['-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', output],
  ])
}

export async function makeVoices(lines: Line[], engine: VoiceEngine, outDir: string) {
  mkdirSync(outDir, { recursive: true })
  const manifestFile = join(outDir, MANIFEST)
  const manifest: Manifest = existsSync(manifestFile)
    ? JSON.parse(readFileSync(manifestFile, 'utf8'))
    : {}
  const save = () => {
    const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => (a < b ? -1 : 1)))
    writeFileSync(manifestFile, `${JSON.stringify(sorted, null, 2)}\n`)
  }
  /** True when the file on disk is still exactly the one we wrote. */
  const ours = (id: string) => manifest[id]?.file === hash(readFileSync(join(outDir, `${id}.mp3`)))

  const result = {
    made: [] as string[],
    kept: [] as string[],
    removed: [] as string[],
    foreign: [] as string[],
  }
  const temp = mkdtempSync(join(tmpdir(), 'voices-'))
  try {
    for (const line of lines) {
      const voice = engine.voices[line.speaker]
      const from = hash(JSON.stringify([PROCESSING, engine.id, voice, speakable(line.text)]))
      const output = join(outDir, `${line.id}.mp3`)
      if (existsSync(output)) {
        // A human recording, or one somebody edited, is theirs to keep.
        if (!ours(line.id)) {
          result.foreign.push(line.id)
          continue
        }
        if (manifest[line.id]?.from === from) {
          result.kept.push(line.id)
          continue
        }
      }
      const next = join(temp, 'next.mp3')
      await encode(await engine.synthesize(speakable(line.text), voice), next, temp)
      const bytes = readFileSync(next)
      writeFileSync(output, bytes)
      manifest[line.id] = { from, file: hash(bytes) }
      result.made.push(line.id)
      // Saved as we go, so an interrupted run carries on where it stopped.
      save()
    }

    const wanted = new Set(lines.map((line) => line.id))
    for (const id of Object.keys(manifest).filter((id) => !wanted.has(id))) {
      const file = join(outDir, `${id}.mp3`)
      if (existsSync(file)) {
        if (ours(id)) {
          rmSync(file)
          result.removed.push(id)
        } else result.foreign.push(id)
      }
      delete manifest[id]
    }
    save()
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
  return result
}
