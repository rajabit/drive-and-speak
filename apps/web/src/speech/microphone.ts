/** Quieter than any speech near a microphone, about -50 dB. The API uses the same limit. */
const SILENCE_RMS = 0.003

export type Tick = {
  /** 0 is silence, 1 is as loud as speech gets. */
  level: number
  secondsLeft: number
}
export type ActiveRecording = {
  /** Ends the recording and hands it to `onEnd`. */
  stop(): void
  /** Throws the recording away; `onEnd` is not called. */
  cancel(): void
}
type Options = {
  maxSeconds: number
  onTick(tick: Tick): void
  /** Gets null when nothing was loud enough to be a voice. */
  onEnd(audio: Blob | null): void
}

/** Opens the microphone and records until stopped or out of time. The audio stays in memory. */
export async function recordMicrophone(options: Options): Promise<ActiveRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  try {
    return record(stream, options)
  } catch (error) {
    // The browser would go on showing that the microphone is in use.
    release(stream)
    throw error
  }
}

function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}

function record(stream: MediaStream, { maxSeconds, onTick, onEnd }: Options): ActiveRecording {
  const recorder = new MediaRecorder(stream)
  const chunks: Blob[] = []
  const endsAt = performance.now() + maxSeconds * 1000
  let cancelled = false
  recorder.ondataavailable = (event) => chunks.push(event.data)
  recorder.start()

  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const meter = openMeter(stream)
  const timer = setInterval(() => {
    const secondsLeft = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000))
    onTick({ level: meter.read(), secondsLeft })
    if (secondsLeft === 0) stop()
  }, 100)
  // Also runs when the microphone is unplugged, so what was said until then still counts.
  recorder.onstop = () => {
    clearInterval(timer)
    release(stream)
    meter.close()
    if (!cancelled) onEnd(meter.heardVoice() ? new Blob(chunks, { type: recorder.mimeType }) : null)
  }

  return {
    stop,
    cancel() {
      cancelled = true
      stop()
    },
  }
}

function openMeter(stream: MediaStream) {
  const context = new AudioContext()
  const analyser = context.createAnalyser()
  // Longer than the time between two readings, so a short word cannot fall in between.
  analyser.fftSize = 8192
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  let loudest = 0
  let measured = false
  return {
    read() {
      if (context.state !== 'running') return 0
      analyser.getFloatTimeDomainData(samples)
      const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
      measured = true
      loudest = Math.max(loudest, rms)
      const decibels = 20 * Math.log10(Math.max(rms, 1e-5))
      return Math.min(1, Math.max(0, (decibels + 50) / 40))
    },
    /** If the browser never let us measure, assume there was a voice and let the API decide. */
    heardVoice: () => !measured || loudest >= SILENCE_RMS,
    close: () => context.close(),
  }
}
