import { useState } from 'react'
import { stopLine } from '../audio/playLine'
import { SpeechError } from './api'
import { useRecorder } from './useRecorder'

type Problem = SpeechError['code'] | 'blocked' | 'nothing-heard'

/** Record, send, get a score. The controls in this folder differ only in what they show. */
export function useScoredRecording<T>(
  score: (audio: Blob) => Promise<T>,
  onScored?: (result: T) => void,
) {
  const recorder = useRecorder()
  const [scoring, setScoring] = useState(false)
  const [result, setResult] = useState<T | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)

  async function toggle() {
    setProblem(null)
    if (recorder.state !== 'recording') {
      stopLine()
      return recorder.start()
    }
    const audio = await recorder.stop()
    if (!audio) return setProblem('nothing-heard')
    setScoring(true)
    try {
      const next = await score(audio)
      setResult(next)
      onScored?.(next)
    } catch (error) {
      setProblem(error instanceof SpeechError ? error.code : 'provider-failed')
    } finally {
      setScoring(false)
    }
  }

  return {
    toggle,
    result,
    recording: recorder.state === 'recording',
    busy: scoring || recorder.state === 'asking',
    problem: recorder.state === 'blocked' ? ('blocked' as const) : problem,
  }
}
