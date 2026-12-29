/** Fastest speed of each gear, in metres per second, and engine turns a minute for each of those. */
const GEARS = [
  [4.8, 520],
  [9, 290],
  [14, 190],
  [20, 140],
  [Number.POSITIVE_INFINITY, 105],
] as const
const IDLE = 800

/** Engine speed, in turns a minute. The gearbox is automatic; pulling hard keeps it higher. */
export function revsAt(speed: number, accelerator: number): number {
  const v = Math.abs(speed)
  for (const [fastest, perSpeed] of GEARS)
    if (v < fastest) return Math.max(IDLE, v * perSpeed) + accelerator * 350
  return IDLE
}

/** Every level is low, so the examiner's voice stays clear above all of it. */
const ENGINE_LEVEL = 0.035
const ROAD_LEVEL = 0.05
const TICK_LEVEL = 0.05
const SMOOTH = 0.12

/** Two seconds of soft, deep noise that joins up with its own beginning. */
function noise(context: AudioContext): AudioBuffer {
  const length = context.sampleRate * 2
  const overlap = context.sampleRate / 4
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  const raw = new Float32Array(length + overlap)
  let last = 0
  for (let i = 0; i < raw.length; i++) {
    last = last * 0.98 + (Math.random() * 2 - 1) * 0.1
    raw[i] = last
  }
  for (let i = 0; i < length; i++) {
    const share = Math.min(1, i / overlap)
    data[i] = (raw[i] ?? 0) * share + (raw[length + i] ?? 0) * (1 - share)
  }
  return buffer
}

/** The hum of the engine and the tyres on the road, heard from inside the car. */
export class DrivingSound {
  private readonly context = new AudioContext()
  private readonly engine: OscillatorNode
  private readonly engineTone: BiquadFilterNode
  private readonly engineLevel: GainNode
  private readonly roadTone: BiquadFilterNode
  private readonly roadLevel: GainNode
  private readonly tickNoise: AudioBuffer

  constructor() {
    const { context } = this
    // A four-cylinder engine heard through the bulkhead: a low note and little above it.
    const strengths = new Float32Array([0, 0.35, 1, 0.25, 0.45, 0.12, 0.2, 0.05, 0.1])
    this.engine = new OscillatorNode(context, { frequency: IDLE / 60 })
    this.engine.setPeriodicWave(
      context.createPeriodicWave(new Float32Array(strengths.length), strengths),
    )
    this.engineTone = this.filter('lowpass', 160)
    this.engineLevel = this.level(0)
    this.engine.connect(this.engineTone).connect(this.engineLevel).connect(context.destination)
    this.engine.start()

    const road = context.createBufferSource()
    road.buffer = this.tickNoise = noise(context)
    road.loop = true
    this.roadTone = this.filter('lowpass', 200)
    this.roadLevel = this.level(0)
    road.connect(this.roadTone).connect(this.roadLevel).connect(context.destination)
    road.start()
    document.addEventListener('visibilitychange', this.hush)
    void this.hush()
  }

  private filter(type: BiquadFilterType, frequency: number) {
    return new BiquadFilterNode(this.context, { type, frequency, Q: 0.5 })
  }

  private level(gain: number) {
    return new GainNode(this.context, { gain })
  }

  /** Silent while the page is hidden. */
  private readonly hush = () => (document.hidden ? this.context.suspend() : this.context.resume())

  /** Call every frame. */
  follow(revs: number, speed: number, accelerator: number) {
    const now = this.context.currentTime
    const v = Math.abs(speed)
    // The strongest note is the second of the wave: two bangs for every turn of the engine.
    this.engine.frequency.setTargetAtTime(revs / 60, now, SMOOTH)
    this.engineTone.frequency.setTargetAtTime(120 + revs * 0.05 + accelerator * 120, now, SMOOTH)
    this.engineLevel.gain.setTargetAtTime(ENGINE_LEVEL * (0.5 + 0.5 * accelerator), now, SMOOTH)
    this.roadTone.frequency.setTargetAtTime(180 + v * 35, now, SMOOTH)
    this.roadLevel.gain.setTargetAtTime(ROAD_LEVEL * Math.min(1.5, v / 9), now, SMOOTH)
  }

  /** The relay of the indicator: "tick" as the lamp comes on, a lower "tock" as it goes off. */
  tick(on: boolean) {
    const { context } = this
    const now = context.currentTime
    const source = context.createBufferSource()
    source.buffer = this.tickNoise
    const tone = new BiquadFilterNode(context, {
      type: 'bandpass',
      frequency: on ? 2300 : 1700,
      Q: 5,
    })
    const level = this.level(0)
    level.gain.setValueAtTime(TICK_LEVEL * 14, now)
    level.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
    source.connect(tone).connect(level).connect(context.destination)
    source.start(now, Math.random(), 0.04)
  }

  stop() {
    document.removeEventListener('visibilitychange', this.hush)
    const { currentTime } = this.context
    this.engineLevel.gain.setTargetAtTime(0, currentTime, SMOOTH)
    this.roadLevel.gain.setTargetAtTime(0, currentTime, SMOOTH)
    setTimeout(() => void this.context.close(), 600)
  }
}
