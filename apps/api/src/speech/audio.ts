import { spawn } from 'node:child_process'
import { MAX_AUDIO_SECONDS } from '@ds/contracts'
import { SpeechFailure } from './provider'

export const SAMPLE_RATE = 16_000
const BYTES_PER_SECOND = SAMPLE_RATE * 2
const DECODE_TIMEOUT_MS = 10_000

const FFMPEG_ARGS = [
  ...['-hide_banner', '-loglevel', 'error', '-threads', '1'],
  // An upload can claim to be a playlist that points at files on this server or at other sites.
  // Reading only from the pipe, and only real audio containers, shuts that off.
  ...['-protocol_whitelist', 'pipe'],
  ...['-format_whitelist', 'matroska,webm,mov,mp4,m4a,ogg,wav,mp3'],
  ...['-i', 'pipe:0', '-map', '0:a:0', '-ac', '1', '-ar', String(SAMPLE_RATE)],
]

/**
 * Any browser recording to 16-bit mono PCM at 16 kHz, cut off at `maxSeconds`. Works in memory:
 * recordings are never written to disk.
 */
export function decode(recording: Uint8Array, maxSeconds = MAX_AUDIO_SECONDS): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(
      'ffmpeg',
      [...FFMPEG_ARGS, '-t', String(maxSeconds), '-f', 's16le', 'pipe:1'],
      { stdio: ['pipe', 'pipe', 'ignore'], timeout: DECODE_TIMEOUT_MS, killSignal: 'SIGKILL' },
    )
    const chunks: Buffer[] = []
    ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
    // ffmpeg stops reading once it has enough audio; the broken pipe is expected.
    ffmpeg.stdin.on('error', () => {})
    ffmpeg.on('error', () => reject(new SpeechFailure('provider-failed', 'ffmpeg did not start')))
    ffmpeg.on('close', (code) => {
      // A damaged file can end in "success" with no sound in it; that is not a silent learner.
      if (code === 0 && chunks.length > 0) resolve(Buffer.concat(chunks))
      else reject(new SpeechFailure('bad-request', 'The recording could not be read as audio'))
    })
    ffmpeg.stdin.end(recording)
  })
}

/** Quieter than any speech near a microphone, about -50 dB. */
const SILENCE_RMS = 100

/** True when no tenth of a second is loud enough to be a voice, so no paid service is needed. */
export function isSilent(pcm: Buffer): boolean {
  const step = BYTES_PER_SECOND / 10
  for (let start = 0; start + step <= pcm.length; start += step) {
    let sum = 0
    for (let i = start; i < start + step; i += 2) sum += pcm.readInt16LE(i) ** 2
    if (Math.sqrt(sum / (step / 2)) >= SILENCE_RMS) return false
  }
  return true
}

/** ffmpeg cannot go back to fill in the length when it writes WAV to a pipe, so do it here. */
export function toWav(pcm: Buffer): Buffer {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(BYTES_PER_SECOND, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}
