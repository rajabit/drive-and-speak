import { spawnSync } from 'node:child_process'
import { fakeSpeech } from './fake'
import { claudeGrader, GRADER_MODEL } from './grade'
import { liveSpeech } from './live'
import type { SpeechProvider } from './provider'
import { speechSuper } from './speechsuper'
import { elevenLabs } from './transcribe'

const KEYS = [
  'SPEECHSUPER_APP',
  'SPEECHSUPER_SECRET',
  'ELEVENLABS_API_KEY',
  'ANTHROPIC_API_KEY',
] as const

/** Live scores with all keys, fake ones with none. Half a set is a mistake, so say so at once. */
export function speechFromEnv(
  env: Record<string, string | undefined>,
  graderModel = GRADER_MODEL,
): SpeechProvider {
  const key = (name: (typeof KEYS)[number]) => env[name]?.trim() ?? ''
  const missing = KEYS.filter((name) => !key(name))
  if (missing.length === KEYS.length) return fakeSpeech
  if (missing.length > 0)
    throw new Error(
      `Speech scoring needs all of its keys. Missing in apps/api/.env: ${missing.join(', ')}. ` +
        'Fill them in, or empty all four to run with fake scores.',
    )
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).error)
    throw new Error('Speech scoring needs ffmpeg on this machine: apt install ffmpeg')
  return liveSpeech({
    pronunciation: speechSuper({
      appKey: key('SPEECHSUPER_APP'),
      secretKey: key('SPEECHSUPER_SECRET'),
    }),
    transcribe: elevenLabs(key('ELEVENLABS_API_KEY')),
    grade: claudeGrader({ apiKey: key('ANTHROPIC_API_KEY'), model: graderModel }),
  })
}
