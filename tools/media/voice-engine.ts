import type { Line } from '@ds/contracts'

export type Speaker = Line['speaker']
export type Sound = { samples: Float32Array; sampleRate: number }

/** Turns text into speech. Everything else about the files is the same for any engine. */
export interface VoiceEngine {
  /** Part of each file's fingerprint: change it when the same voice would sound different. */
  readonly id: string
  readonly voices: Record<Speaker, string>
  synthesize(text: string, voice: string): Promise<Sound>
}

/** A tone as long as the sentence, between silences. For trying the tool without a model. */
export const standInEngine: VoiceEngine = {
  id: 'stand-in',
  voices: { narrator: 'low', examiner: 'lower', satnav: 'high', learner: 'higher' },
  async synthesize(text, voice) {
    const sampleRate = 24_000
    const pause = sampleRate * 0.4
    const speech = Math.round(sampleRate * (0.15 + text.length * 0.05))
    const samples = new Float32Array(speech + pause * 2)
    const pitch = { low: 220, lower: 160, high: 440, higher: 520 }[voice] ?? 300
    // Uneven levels, so that evening them out has something to do.
    const level = 0.03 + (text.length % 7) * 0.06
    for (let i = 0; i < speech; i++)
      samples[pause + i] = level * Math.sin((2 * Math.PI * pitch * i) / sampleRate)
    return { samples, sampleRate }
  },
}
