import { type ClipUrls, clips, clipUrls } from '@ds/content'
import {
  CanvasTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Texture as ThreeTexture,
  VideoTexture,
} from 'three'
import { Countdown } from '../countdown'
import { paintFallback } from './fallback'

/** A still has no end of its own, so a scene that waits for it goes on after this long. */
const STILL_MS = 4000
/** A picture or video that shows nothing for this long counts as broken. */
const STALL_MS = 10_000
const DISSOLVE_SECONDS = 0.4
/** The first frame after a rest reports the whole rest as its length, which would skip the dissolve. */
const LONGEST_FRAME = 0.05
/** Only used for soft light, so a small copy is enough and saves a lot of memory. */
const LIGHT_WIDTH = 1024

export type ScreenSize = 'phone' | 'desktop'

/** Shared by the backdrop and the car's mirrors. Yaw is in turns, not degrees. */
export type PanoramaUniforms = {
  view: { value: Texture }
  viewYaw: { value: number }
  before: { value: Texture }
  beforeYaw: { value: number }
  /** 1 shows only the previous picture, 0 only the current one. */
  dissolve: { value: number }
}

/** One clip: its still picture and, if it has one, its video. */
type Place = {
  yaw: number
  /** Settles when the still has loaded or turned out to be missing. */
  still: Promise<void>
  picture: Texture | null
  light: Texture | null
  video: HTMLVideoElement | null
  movie: Texture | null
  loop: boolean
  /** Files to try if the current video cannot be played, best first. */
  otherSources: string[]
}

type Showing = { place: Place; waitForEnd: boolean; onEnded(): void; ended: boolean }

/**
 * The 360° surroundings. Shows the still first, then the video on top once it
 * really plays; if anything fails to load, what is already visible stays.
 */
export class Panorama {
  readonly uniforms: PanoramaUniforms
  /** Called when the picture changes, so the screen can be drawn again. */
  onChange: (() => void) | null = null
  private readonly fallback: Texture
  private readonly fallbackLight: Texture
  private readonly places = new Map<string, Place>()
  private showing: Showing | null = null
  /** The place on screen. Behind `showing` until the new still has loaded. */
  private visible: Place | null = null
  private fading: Place | null = null
  private next: Place | null = null
  private countdown: Countdown | null = null
  private paused = false

  constructor(private readonly size: ScreenSize) {
    const canvas = paintFallback(LIGHT_WIDTH)
    this.fallback = asPicture(new CanvasTexture(canvas))
    this.fallbackLight = asLight(new CanvasTexture(canvas))
    this.uniforms = {
      view: { value: this.fallback },
      viewYaw: { value: 0 },
      before: { value: this.fallback },
      beforeYaw: { value: 0 },
      dissolve: { value: 0 },
    }
  }

  /** Small copy of the current picture, to light the car with. */
  get light() {
    return this.visible?.light ?? this.fallbackLight
  }

  get moving() {
    const video = this.showing?.place.video
    return this.uniforms.dissolve.value > 0 || (video != null && !video.paused)
  }

  playsVideo(clipId: string | undefined) {
    return clipId !== undefined && this.places.get(clipId)?.video != null
  }

  show(clipId: string, waitForEnd: boolean, onEnded: () => void) {
    const place = this.open(clipId)
    this.stopCountdown()
    this.showing?.place.video?.pause()
    const showing: Showing = { place, waitForEnd, onEnded, ended: false }
    this.showing = showing
    place.still.then(() => {
      if (this.showing !== showing) return
      if (!place.movie) this.present(place)
      if (!place.video) this.startCountdown(STILL_MS, () => this.finish(showing))
    })
    if (place.video) this.startVideo(showing, place.video)
    this.closeUnused()
  }

  /** Gets the next place ready. Anything no longer needed is let go. */
  preload(clipId: string | null) {
    this.next = clipId ? this.open(clipId) : null
    this.closeUnused()
  }

  setPaused(paused: boolean) {
    this.paused = paused
    const video = this.showing?.place.video
    if (paused) {
      this.countdown?.hold()
      video?.pause()
    } else {
      this.countdown?.run()
      if (video && !this.showing?.ended) video.play().catch(() => {})
    }
  }

  /** Call once per frame. */
  update(seconds: number) {
    const { view, before, dissolve } = this.uniforms
    if (dissolve.value === 0) return
    dissolve.value = Math.max(
      0,
      dissolve.value - Math.min(seconds, LONGEST_FRAME) / DISSOLVE_SECONDS,
    )
    if (dissolve.value > 0) return
    // The old picture is let go below, and drawing would load it onto the graphics card again.
    before.value = view.value
    this.fading = null
    this.closeUnused()
  }

  /** Lets go of every picture and video. Can be used again afterwards. */
  release() {
    this.stopCountdown()
    this.showing = this.visible = this.fading = this.next = null
    this.uniforms.view.value = this.uniforms.before.value = this.fallback
    this.uniforms.dissolve.value = 0
    this.closeUnused()
  }

  private open(clipId: string): Place {
    const known = this.places.get(clipId)
    if (known) return known
    const clip = clips.get(clipId)
    if (!clip) throw new Error(`Unknown clip "${clipId}"`)
    const urls = clipUrls(clip)
    const [source, ...otherSources] = videoSources(urls, this.size)
    const place: Place = {
      yaw: clip.yawOffset / 360,
      still: Promise.resolve(),
      picture: null,
      light: null,
      video: source ? createVideo(source) : null,
      movie: null,
      loop: clip.loop,
      otherSources,
    }
    const loaded = loadImage(urls.still).then(
      (image) => {
        if (this.places.get(clipId) !== place) return
        place.picture = asPicture(new ThreeTexture(image))
        place.picture.needsUpdate = true
        place.light = asLight(new CanvasTexture(shrink(image)))
        // Later than anyone waited for, but still better than the plain sky.
        if (this.visible === place && !place.movie) this.present(place)
      },
      // No picture: the plain sky and road stand in.
      () => {},
    )
    // On a connection that hangs, the scene goes on without its picture.
    place.still = Promise.race([loaded, wait(STALL_MS)])
    this.places.set(clipId, place)
    return place
  }

  private startVideo(showing: Showing, video: HTMLVideoElement) {
    const { place } = showing
    const isCurrent = () => this.showing === showing && place.video === video
    const giveUp = () => {
      if (!isCurrent()) return
      this.closeVideo(place)
      place.still.then(() => {
        if (this.showing !== showing) return
        this.present(place)
        this.startCountdown(STILL_MS, () => this.finish(showing))
      })
    }
    const play = () => {
      if (this.paused) return
      // A file that cannot be played also fires `error`; here only a blocked start matters.
      video.play().catch((error: DOMException) => {
        if (error.name === 'NotAllowedError') giveUp()
      })
    }
    const tryNextSource = () => {
      if (!isCurrent()) return
      const source = place.otherSources.shift()
      if (!source) return giveUp()
      video.src = source
      play()
    }
    const reveal = () => {
      if (!isCurrent()) return
      place.movie ??= asPicture(new VideoTexture(video))
      this.present(place)
    }
    video.loop = place.loop && !showing.waitForEnd
    video.onplaying = () => {
      if (!isCurrent()) return
      this.stopCountdown()
      // "playing" can come before there is a picture, which would flash black.
      if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(reveal)
      else reveal()
    }
    video.onwaiting = () => isCurrent() && this.startCountdown(STALL_MS, giveUp)
    video.onended = () => isCurrent() && this.finish(showing)
    video.onerror = tryNextSource
    this.startCountdown(STALL_MS, giveUp)
    if (video.error) return tryNextSource()
    video.currentTime = 0
    play()
  }

  private finish(showing: Showing) {
    if (this.showing !== showing || showing.ended) return
    showing.ended = true
    this.stopCountdown()
    if (showing.waitForEnd) showing.onEnded()
  }

  private present(place: Place) {
    const { view, viewYaw, before, beforeYaw, dissolve } = this.uniforms
    const picture = place.movie ?? place.picture ?? this.fallback
    if (view.value !== picture || viewYaw.value !== place.yaw) {
      before.value = view.value
      beforeYaw.value = viewYaw.value
      dissolve.value = 1
      view.value = picture
      viewYaw.value = place.yaw
      this.fading = this.visible
    }
    this.visible = place
    this.onChange?.()
  }

  private closeUnused() {
    const used = [this.showing?.place, this.visible, this.fading, this.next]
    for (const [id, place] of this.places) {
      if (used.includes(place)) continue
      this.places.delete(id)
      this.closeVideo(place)
      place.picture?.dispose()
      place.light?.dispose()
    }
  }

  /** Phones allow only a few videos at once, and removing `src` is what frees one. */
  private closeVideo(place: Place) {
    const { video, movie } = place
    if (!video) return
    video.onplaying = video.onwaiting = video.onended = video.onerror = null
    video.pause()
    video.removeAttribute('src')
    video.load()
    place.video = null
    place.movie = null
    if (!movie) return
    for (const slot of [this.uniforms.view, this.uniforms.before])
      if (slot.value === movie) slot.value = place.picture ?? this.fallback
    movie.dispose()
  }

  private startCountdown(ms: number, onDone: () => void) {
    this.stopCountdown()
    this.countdown = new Countdown(ms, onDone)
    if (!this.paused) this.countdown.run()
  }

  private stopCountdown() {
    this.countdown?.hold()
    this.countdown = null
  }
}

/** Raw colours in, raw colours out: the backdrop shader does no conversion. */
function asPicture<T extends Texture>(texture: T): T {
  texture.wrapS = RepeatWrapping
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  return texture
}

function asLight<T extends Texture>(texture: T): T {
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = SRGBColorSpace
  return texture
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

function shrink(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = LIGHT_WIDTH
  canvas.height = LIGHT_WIDTH / 2
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Best first. A desktop that cannot play the large file tries the phone one. */
export function videoSources({ phone, desktop }: ClipUrls, size: ScreenSize): string[] {
  const wanted = size === 'desktop' ? [desktop, phone] : [phone]
  return wanted.filter((url) => url !== undefined)
}

function createVideo(source: string): HTMLVideoElement {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = source
  return video
}
