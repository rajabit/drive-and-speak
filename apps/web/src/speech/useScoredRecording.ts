import { useEffect, useRef, useState } from 'react'
import { reachedLimit, signedOut, usedAllowance } from '../account/session'
import { stopLine } from '../audio/playLine'
import { SpeechError } from './api'
import { useConsent } from './consent'
import { type MicrophoneProblem, useRecorder } from './useRecorder'

export type Problem = SpeechError['code'] | MicrophoneProblem

type Options<T> = {
  maxSeconds: number
  score(audio: Blob): Promise<T>
  onScored?(result: T): void
}

/** Consent, record, send, get a score. The controls in this folder differ only in what they show. */
export function useScoredRecording<T>({ maxSeconds, score, onScored }: Options<T>) {
  const consent = useConsent()
  const [askingConsent, setAskingConsent] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [result, setResult] = useState<T | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const latest = useRef({ score, onScored })
  const mounted = useRef(true)
  useEffect(() => {
    latest.current = { score, onScored }
  })
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const recorder = useRecorder({ maxSeconds, onEnd: send, onProblem: setProblem })

  async function send(audio: Blob | null) {
    if (!audio) return setProblem('nothing-heard')
    setScoring(true)
    try {
      const next = await latest.current.score(audio)
      usedAllowance()
      // The learner may have moved on; a late score must not count for the next question.
      if (!mounted.current) return
      setResult(next)
      latest.current.onScored?.(next)
    } catch (error) {
      if (error instanceof SpeechError) {
        if (error.code === 'sign-in-required') signedOut()
        if (error.limit) reachedLimit(error.limit)
      }
      setProblem(error instanceof SpeechError ? error.code : 'provider-failed')
    } finally {
      setScoring(false)
    }
  }

  function record() {
    setProblem(null)
    setResult(null)
    stopLine()
    recorder.start()
  }

  return {
    phase: askingConsent ? 'consent' : scoring ? 'scoring' : recorder.state,
    level: recorder.level,
    secondsLeft: recorder.secondsLeft,
    result,
    problem,
    start: () => (consent.given ? record() : setAskingConsent(true)),
    stop: recorder.stop,
    cancel: recorder.cancel,
    agree() {
      consent.setGiven(true)
      setAskingConsent(false)
      record()
    },
    decline: () => setAskingConsent(false),
  } as const
}
export type ScoredRecording<T> = ReturnType<typeof useScoredRecording<T>>
