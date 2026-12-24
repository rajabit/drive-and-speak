import { useCallback, useEffect, useRef, useState } from 'react'
import { type ActiveRecording, recordMicrophone, type Tick } from './microphone'

export type RecorderState = 'idle' | 'asking' | 'recording'
export type MicrophoneProblem = 'blocked' | 'no-microphone'

type Options = {
  maxSeconds: number
  /** Gets the recording when the learner stops or time runs out; null if nothing was heard. */
  onEnd(audio: Blob | null): void
  onProblem(problem: MicrophoneProblem): void
}

/** Records the microphone, with a live level and the time left. */
export function useRecorder(options: Options) {
  const [state, setState] = useState<RecorderState>('idle')
  const [tick, setTick] = useState<Tick>({ level: 0, secondsLeft: options.maxSeconds })
  const active = useRef<ActiveRecording | null>(null)
  /** Goes up when a recording is started or given up, so a late microphone knows it is unwanted. */
  const turn = useRef(0)
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

  const cancel = useCallback(() => {
    turn.current++
    active.current?.cancel()
    active.current = null
    setState('idle')
  }, [])
  useEffect(() => {
    // Nothing is recorded while nobody can see that it is.
    const hide = () => document.hidden && cancel()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      cancel()
    }
  }, [cancel])

  const start = useCallback(async () => {
    const mine = ++turn.current
    const { maxSeconds } = latest.current
    setState('asking')
    setTick({ level: 0, secondsLeft: maxSeconds })
    try {
      const recording = await recordMicrophone({
        maxSeconds,
        onTick: setTick,
        onEnd(audio) {
          active.current = null
          setState('idle')
          latest.current.onEnd(audio)
        },
      })
      if (mine !== turn.current) return recording.cancel()
      active.current = recording
      setState('recording')
    } catch (error) {
      if (mine !== turn.current) return
      setState('idle')
      const refused = error instanceof DOMException && error.name === 'NotAllowedError'
      latest.current.onProblem(refused ? 'blocked' : 'no-microphone')
    }
  }, [])

  const stop = useCallback(() => active.current?.stop(), [])

  return { state, ...tick, start, stop, cancel }
}
