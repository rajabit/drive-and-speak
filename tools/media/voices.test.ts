import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Line } from '@ds/contracts'
import { describe, expect, it } from 'vitest'
import { standInEngine, type VoiceEngine } from './voice-engine'
import { makeVoices, speakable, TARGET_LUFS } from './voices'

const line = (id: string, text: string, speaker: Line['speaker'] = 'narrator'): Line => ({
  id,
  text,
  speaker,
  fa: '-',
})
const probe = (file: string, entry: string) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', entry, '-of', 'csv=p=0', file])
    .toString()
    .trim()
const loudness = (file: string) => {
  const { stderr } = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-stream_loop',
      '-1',
      '-i',
      file,
      '-t',
      '6',
      '-af',
      'ebur128',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  )
  return Number(stderr.split('Summary:')[1]?.match(/I:\s*(-?[\d.]+) LUFS/)?.[1])
}

describe('speakable', () => {
  it('reads official wording the way a person would', () => {
    expect(speakable('how you’d use the rear fog light(s) and it/them')).toBe(
      "how you'd yooz the rear fog lights and it or them",
    )
  })

  it('respells words the voice gets wrong, and only those', () => {
    expect(speakable('Rear demister')).toBe('Rear dee-mister')
    expect(speakable('open and close the side window')).toBe('open and cloze the side window')
    expect(speakable('The wheel is very close to the kerb.')).toBe(
      'The wheel is very close to the kerb.',
    )
    expect(speakable('Everyone used it because it was useful.')).toBe(
      'Everyone used it because it was useful.',
    )
  })
})

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0

describe.skipIf(!hasFfmpeg)('makeVoices', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'voice-test-'))

  it('writes trimmed, evenly loud mono files', async () => {
    const out = dir()
    const quiet = 'a'.repeat(7)
    const loud = 'a'.repeat(13)
    await makeVoices(
      [line('quiet', quiet), line('loud', loud), line('word', 'Hi')],
      standInEngine,
      out,
    )
    for (const id of ['quiet', 'loud', 'word']) {
      const file = join(out, `${id}.mp3`)
      expect(probe(file, 'stream=codec_name,channels,bit_rate')).toBe('mp3,1,64000')
      expect(Math.abs(loudness(file) - TARGET_LUFS)).toBeLessThan(1.5)
    }
    // 0.5 s of tone between 0.8 s of silence.
    expect(Number(probe(join(out, 'quiet.mp3'), 'format=duration'))).toBeLessThan(0.75)
  }, 30_000)

  it('only remakes what changed, and only removes its own files', async () => {
    const out = dir()
    writeFileSync(join(out, 'recorded.mp3'), 'a human recording')
    writeFileSync(join(out, 'notes.txt'), 'not mine')
    const first = [line('one', 'One.'), line('two', 'Two.'), line('recorded', 'Mine.')]
    const made = await makeVoices(first, standInEngine, out)
    expect(made).toMatchObject({ made: ['one', 'two'], foreign: ['recorded'] })

    const second = [line('one', 'One, changed.'), line('recorded', 'Mine.')]
    const next = await makeVoices(second, standInEngine, out)
    expect(next).toMatchObject({ made: ['one'], removed: ['two'], kept: [] })
    expect(await makeVoices(second, standInEngine, out)).toMatchObject({ made: [], kept: ['one'] })

    const newVoice: VoiceEngine = {
      ...standInEngine,
      voices: { ...standInEngine.voices, narrator: 'high' },
    }
    expect((await makeVoices(second, newVoice, out)).made).toEqual(['one'])
    expect(readFileSync(join(out, 'recorded.mp3'), 'utf8')).toBe('a human recording')
    expect(existsSync(join(out, 'notes.txt'))).toBe(true)
  }, 30_000)
})
