import { Euler, MathUtils, type PerspectiveCamera, Quaternion } from 'three'

const { degToRad, clamp } = MathUtils
/** Far enough to look over the shoulder. */
const FURTHEST = degToRad(130)
const HIGHEST = degToRad(45)
const LOWEST = degToRad(-50)
/** Looking a little down, as drivers do, brings the dials into view. */
const PITCH = degToRad(-6)
/** The head turns further than the mouse moves, so one drag reaches the side window. */
const DRAG = 1.8
const KEY_LOOK = degToRad(75)
const TURN_RATE = 6
const RETURN_RATE = 2
/** Share of the front wheels' angle by which a driver looks into a bend. */
const INTO_BEND = 0.35
const MOVING = 0.5
const STILL = 0.0005

const facing = new Euler(0, 0, 0, 'YXZ')
const turned = new Quaternion()

/** Where the learner looks from the driver's seat. It turns; it never moves in the car. */
export class Head {
  private yaw = 0
  private pitch = 0
  private keyed = 0
  private bend = 0
  private held: number | null = null
  private x = 0
  private y = 0

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: PerspectiveCamera,
    /** Asks for a new picture. */
    private readonly onMove: () => void,
  ) {
    canvas.addEventListener('pointerdown', this.down)
    window.addEventListener('pointermove', this.move)
    window.addEventListener('pointerup', this.up)
    window.addEventListener('pointercancel', this.up)
  }

  private readonly down = (event: PointerEvent) => {
    this.held ??= event.pointerId
    this.x = event.clientX
    this.y = event.clientY
  }

  private readonly move = (event: PointerEvent) => {
    if (event.pointerId !== this.held) return
    const perPixel = (degToRad(this.camera.fov) / this.canvas.clientHeight) * DRAG
    this.yaw = clamp(this.yaw + (event.clientX - this.x) * perPixel, -FURTHEST, FURTHEST)
    this.pitch = clamp(this.pitch + (event.clientY - this.y) * perPixel, LOWEST, HIGHEST)
    this.x = event.clientX
    this.y = event.clientY
    this.onMove()
  }

  private readonly up = (event: PointerEvent) => {
    if (event.pointerId === this.held) this.held = null
    this.onMove()
  }

  /** Turns the camera within the car. `key` is 1 for left, -1 for right. True while it still moves. */
  update(seconds: number, car: { speed: number; wheels: number }, key: number): boolean {
    const back = this.held === null && Math.abs(car.speed) > MOVING
    if (back) {
      const stay = Math.exp(-RETURN_RATE * seconds)
      this.yaw *= stay
      this.pitch *= stay
    }
    const keyed = key * KEY_LOOK - this.keyed
    this.keyed += keyed * (1 - Math.exp(-TURN_RATE * seconds))
    const wanted = calm.matches ? 0 : car.wheels * INTO_BEND * Math.min(1, Math.abs(car.speed) / 3)
    this.bend += (wanted - this.bend) * (1 - Math.exp(-3 * seconds))
    // The camera's own front is -Z and the car faces +Z.
    const yaw = clamp(this.yaw + this.keyed + this.bend, -FURTHEST, FURTHEST)
    this.camera.quaternion.copy(
      turned.setFromEuler(facing.set(PITCH + this.pitch, Math.PI + yaw, 0)),
    )
    return Math.abs(keyed) > STILL
  }

  recentre() {
    this.yaw = this.pitch = this.keyed = this.bend = 0
  }

  stop() {
    this.canvas.removeEventListener('pointerdown', this.down)
    window.removeEventListener('pointermove', this.move)
    window.removeEventListener('pointerup', this.up)
    window.removeEventListener('pointercancel', this.up)
  }
}

/** For people whom movement on screen makes unwell. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)')
