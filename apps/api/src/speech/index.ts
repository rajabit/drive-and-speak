import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fakeSpeech } from './fake'
import { DEFAULT_MODEL, gemini } from './gemini'
import { geminiGrader } from './grade'
import { liveSpeech } from './live'
import { geminiPronunciation } from './pronounce'
import type { SpeechProvider } from './provider'
import { speechSuper } from './speechsuper'
import { geminiTranscriber } from './transcribe'

type Env = Record<string, string | undefined>
type Setting =
  | 'GEMINI_API_KEY'
  | 'GEMINI_CHAT_MODEL'
  | 'SPEECHSUPER_APP'
  | 'SPEECHSUPER_SECRET'
  | 'INTERNAL_SERVICE_KEY'

/**
 * Reads the speech settings and the service key, by the names the LinguaCulture app uses.
 * SPEECH_CONFIG_FILE can point at that app's own .env, so each key stays in one place; nothing else
 * in that file is used.
 */
export function speechSettings(env: Env): (name: Setting) => string {
  const file = env.SPEECH_CONFIG_FILE?.trim()
  let shared: Env = {}
  if (file) {
    try {
      shared = parseEnv(readFileSync(file, 'utf8'))
    } catch {
      throw new Error(`SPEECH_CONFIG_FILE points at a file that cannot be read: ${file}`)
    }
  }
  return (name) => env[name]?.trim() || shared[name]?.trim() || ''
}

/**
 * Gemini writes down and grades open answers. SpeechSuper scores pronunciation when it has keys;
 * otherwise Gemini does that too. Without any keys the scores are made up.
 */
export function speechFromEnv(env: Env, model?: string): SpeechProvider {
  const setting = speechSettings(env)
  const apiKey = setting('GEMINI_API_KEY')
  const superKeys = {
    appKey: setting('SPEECHSUPER_APP'),
    secretKey: setting('SPEECHSUPER_SECRET'),
  }
  const hasSuper = Boolean(superKeys.appKey && superKeys.secretKey)
  if (!hasSuper && (superKeys.appKey || superKeys.secretKey))
    throw new Error('SpeechSuper needs both SPEECHSUPER_APP and SPEECHSUPER_SECRET')
  if (!apiKey) {
    if (hasSuper)
      throw new Error('SpeechSuper cannot check open answers. Fill in GEMINI_API_KEY as well.')
    const where = env.SPEECH_CONFIG_FILE?.trim() || 'apps/api/.env'
    return { ...fakeSpeech, by: `made up, because GEMINI_API_KEY is empty in ${where}` }
  }
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).error)
    throw new Error('Speech scoring needs ffmpeg on this machine: apt install ffmpeg')
  const ask = gemini({ apiKey, model: model || setting('GEMINI_CHAT_MODEL') || DEFAULT_MODEL })
  return liveSpeech({
    by: hasSuper ? 'SpeechSuper and Gemini' : 'Gemini',
    drivers: { lines: hasSuper ? 'speechsuper' : 'gemini', answers: 'gemini' },
    pronunciation: hasSuper ? speechSuper(superKeys) : geminiPronunciation(ask),
    transcribe: geminiTranscriber(ask),
    grade: geminiGrader(ask),
  })
}
