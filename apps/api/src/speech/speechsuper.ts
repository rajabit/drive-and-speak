import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { decode, isSilent, SAMPLE_RATE, toWav } from './audio'
import { type HttpOptions, post, TemporaryFault } from './http'
import { bare, nothingSaid, wordsOf } from './line'
import { type LineScore, type PronunciationScorer, SpeechFailure } from './provider'

const URL = 'https://api.speechsuper.com'
/** The service refuses longer recordings of a single word. */
const MAX_WORD_SECONDS = 20
/** Said for every learner: the service needs a name here but should not be able to tell them apart. */
const USER_ID = 'drive-and-speak'

const score = z.number().transform((value) => Math.round(Math.min(100, Math.max(0, value))))
const ResultSchema = z.object({
  overall: score,
  warning: z.array(z.object({ code: z.number() })).default([]),
  words: z
    .array(
      z.object({
        word: z.string(),
        /** 1 marks punctuation. */
        charType: z.number().default(0),
        scores: z.object({ overall: score }),
        phonemes: z.array(z.object({ phoneme: z.string(), pronunciation: score })).default([]),
      }),
    )
    .min(1),
})
/** Faults arrive with HTTP 200 and an `errId`. */
const ReplySchema = z.object({ errId: z.number().optional(), result: z.unknown().optional() })
/** "Auth server response error" and "The core process failed": theirs, and short-lived. */
const TEMPORARY_ERRORS = [41031, 51001]
const NO_VOICE = 1001

export type SpeechSuperKeys = { appKey: string; secretKey: string }

/** Scores a recording of a known line against British pronunciation, down to single sounds. */
export function speechSuper(keys: SpeechSuperKeys, http: HttpOptions = {}): PronunciationScorer {
  return async (recording, line, onFree) => {
    const words = wordsOf(line)
    const text = words.join(' ')
    const single = words.length === 1
    const pcm = await decode(recording, single ? MAX_WORD_SECONDS : undefined)
    if (isSilent(pcm)) {
      onFree?.()
      return nothingSaid(words)
    }

    const coreType = single ? 'word.eval' : 'sent.eval'
    const form = new FormData()
    form.set('text', JSON.stringify(request(keys, coreType, single ? bare(text) : text)))
    form.set('audio', new Blob([new Uint8Array(toWav(pcm))]), 'audio.wav')
    return post(
      {
        service: 'SpeechSuper',
        url: `${URL}/${coreType}`,
        headers: { 'Request-Index': '0' },
        body: form,
        read: (body) => readResult(body, words),
      },
      http,
    )
  }
}

/** Same request as the client's LinguaCulture app, plus the British accent and IPA symbols. */
function request({ appKey, secretKey }: SpeechSuperKeys, coreType: string, refText: string) {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const sign = (text: string) => createHash('sha1').update(text).digest('hex')
  const app = { applicationId: appKey, timestamp }
  return {
    connect: {
      cmd: 'connect',
      param: {
        sdk: { protocol: 2, version: 16777472, source: 9 },
        app: { ...app, sig: sign(appKey + timestamp + secretKey) },
      },
    },
    start: {
      cmd: 'start',
      param: {
        app: { ...app, userId: USER_ID, sig: sign(appKey + timestamp + USER_ID + secretKey) },
        audio: { audioType: 'wav', channel: 1, sampleBytes: 2, sampleRate: SAMPLE_RATE },
        request: {
          tokenId: randomUUID(),
          coreType,
          refText,
          dict_dialect: 'en_br',
          dict_type: 'IPA88',
          phoneme_output: 1,
          getParam: 0,
        },
      },
    },
  }
}

function readResult(body: unknown, words: string[]): LineScore {
  const reply = ReplySchema.safeParse(body)
  if (reply.data?.errId) {
    const message = `SpeechSuper error ${reply.data.errId}`
    if (TEMPORARY_ERRORS.includes(reply.data.errId)) throw new TemporaryFault(message)
    throw new SpeechFailure('provider-failed', message)
  }
  const result = ResultSchema.safeParse(reply.data?.result)
  if (!result.success)
    throw new SpeechFailure('provider-failed', 'SpeechSuper sent a reply without scores')
  if (result.data.warning.some((warning) => warning.code === NO_VOICE)) return nothingSaid(words)
  return {
    overall: result.data.overall,
    words: result.data.words
      .filter((word) => word.charType === 0)
      .map((word) => ({
        text: bare(word.word),
        score: word.scores.overall,
        phonemes: word.phonemes.map((sound) => ({
          ipa: sound.phoneme,
          score: sound.pronunciation,
        })),
      })),
  }
}
