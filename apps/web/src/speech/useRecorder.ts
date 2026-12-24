import { useCallback, useEffect, useRef, useState } from 'react'

export type RecorderState = 'idle' | 'asking' | 'recording' | 'blocked'

/** Records the microphone. `stop` returns the recording, or null if nothing was captured. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>('idle')
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])

  const release = useCallback(() => {
    for (const track of recorder.current?.stream.getTracks() ?? []) track.stop()
    recorder.current = null
  }, [])
  useEffect(() => release, [release])

  const start = useCallback(async () => {
    setState('asking')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      const next = new MediaRecorder(stream)
      chunks.current = []
      next.ondataavailable = (event) => chunks.current.push(event.data)
      recorder.current = next
      next.start()
      setState('recording')
    } catch {
      setState('blocked')
    }
  }, [])

  const stop = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        const active = recorder.current
        if (!active || active.state === 'inactive') return resolve(null)
        active.onstop = () => {
          const audio = new Blob(chunks.current, { type: active.mimeType })
          release()
          setState('idle')
          resolve(audio.size > 0 ? audio : null)
        }
        active.stop()
      }),
    [release],
  )

  return { state, start, stop }
}
