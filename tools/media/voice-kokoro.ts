/**
 * Kokoro-82M through kokoro-js. Runs from model files already on disk and never
 * goes to the network: see MODEL_FILES for what has to be there.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { VoiceEngine } from './voice-engine'

export const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX'
export const MODEL_FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model.onnx',
]

export async function kokoroEngine(modelsDir: string): Promise<VoiceEngine> {
  const missing = MODEL_FILES.filter((file) => !existsSync(join(modelsDir, MODEL_ID, file)))
  if (missing.length > 0)
    throw new Error(
      `Kokoro model files are missing from ${join(modelsDir, MODEL_ID)}: ${missing.join(', ')}.\n` +
        `They come from https://huggingface.co/${MODEL_ID} (Apache-2.0).`,
    )
  const { env } = await import('@huggingface/transformers')
  env.allowRemoteModels = false
  env.localModelPath = modelsDir
  const { KokoroTTS } = await import('kokoro-js')
  const tts = await KokoroTTS.from_pretrained(MODEL_ID, { dtype: 'fp32', device: 'cpu' })

  return {
    id: 'kokoro-82m-v1.0-fp32',
    // British voices only; the voice files come inside the npm package.
    // The narrator teaches A2 learners, so she speaks slower; the others talk as people do.
    voices: {
      narrator: 'bf_emma@0.8',
      examiner: 'bm_george',
      satnav: 'bf_isabella',
      learner: 'bm_fable',
    },
    async synthesize(text, voice) {
      const [name, speed = '1'] = voice.split('@')
      const audio = await tts.generate(text, { voice: name as 'bf_emma', speed: Number(speed) })
      return { samples: audio.audio as Float32Array, sampleRate: audio.sampling_rate }
    },
  }
}
