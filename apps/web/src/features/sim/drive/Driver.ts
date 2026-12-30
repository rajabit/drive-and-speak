import type { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { Car } from '../../../car/Car'
import { type Indicator, useSim } from '../store'
import { Cockpit } from './Cockpit'
import { type Controls, listenToKeys } from './controls'
import { calm, Head } from './Head'
import { flick } from './indicators'
import { signalsOf } from './lights'
import { RoadBehind } from './mirror'
import { type Input, MPH } from './physics'
import { DrivingSound, revsAt } from './sound'
import { advance, newTrip, type Orders, roundOf, type Trip } from './trip'

/** Where the needles are at the end of the car's own animations. */
const SPEEDOMETER_MPH = 30
const REV_COUNTER_REVS = 2500
/** How far the steering wheel turns for each turn of the front wheels. */
const STEERING_RATIO = 11
/** Frames drawn before the screen is told that all is ready: the first ones are slow. */
const WARM_UP = 3
const LONGEST_FRAME = 0.1
/** The rev counter's needle takes a moment to follow a change of gear. */
const NEEDLE_RATE = 6
const SETTLED = 0.002

const NOTHING: Input = { go: 0, brake: 0, steer: 0 }

/** Joins the drive, the store and what the learner sees and hears. */
export class Driver {
  private readonly behind: RoadBehind | null
  private readonly cockpit: Cockpit
  private readonly head: Head
  private trip: Trip = newTrip()
  private readonly orders: Orders = {
    driving: false,
    assisted: false,
    picked: null,
    pickedNext: null,
    pickedLights: null,
    pickedExit: null,
    pickedBay: null,
  }
  private drive = useSim.getState().drive
  private controls: Controls | null = null
  private sound: DrivingSound | null = null
  private indicator: Indicator = 'off'
  private lampLit = false
  private braking = false
  private revs = revsAt(0, 0)
  private frames = 0

  constructor(
    private readonly car: Car,
    /** Holds the car, in the street. */
    private readonly place: Group,
    private readonly camera: PerspectiveCamera,
    private readonly renderer: WebGLRenderer,
    /** Asks for another frame. */
    private readonly invalidate: () => void,
    mirrors: boolean,
  ) {
    this.behind = mirrors ? new RoadBehind() : null
    this.cockpit = new Cockpit(car, renderer, this.behind?.texture ?? null)
    place.add(this.cockpit.group)
    if (this.behind) place.add(this.behind.camera)
    this.head = new Head(renderer.domElement, camera, invalidate)
  }

  /** Call every frame. */
  update(scene: Scene, frame: number) {
    const seconds = Math.min(frame, LONGEST_FRAME)
    const state = useSim.getState()
    const driving = state.phase === 'driving'
    if (state.drive !== this.drive) this.startAgain(state.drive)
    this.listen(driving)

    const { trip } = this
    const { car } = trip
    // One object for all frames, so there is nothing to tidy up.
    const { orders } = this
    orders.driving = driving
    orders.assisted = state.assisted
    orders.picked = state.picked
    orders.pickedNext = state.pickedNext
    orders.pickedLights = state.pickedLights
    orders.pickedExit = state.pickedExit
    orders.pickedBay = state.pickedBay
    advance(trip, seconds, this.controls?.input ?? NOTHING, orders)
    if (!driving) trip.stalk.on = 'off'

    this.placeCar()
    this.moveControls(seconds)
    this.setLamps()
    const looking = this.head.update(seconds, car, this.controls?.look ?? 0)
    this.camera.quaternion.premultiply(this.place.quaternion)
    this.camera.position.copy(this.cockpit.eye).applyMatrix4(this.place.matrixWorld)
    this.behind?.update(this.renderer, scene, this.place)
    this.sound?.follow(this.revs, car.speed, car.accelerator)
    this.tell(state)

    const moving = car.speed !== 0 || Math.abs(car.pitchRate) + Math.abs(car.rollRate) > SETTLED
    if (driving || moving || looking || this.frames <= WARM_UP) this.invalidate()
  }

  private startAgain(drive: number) {
    this.drive = drive
    this.trip = newTrip()
    this.head.recentre()
  }

  private listen(driving: boolean) {
    if (driving === (this.controls !== null)) return
    this.controls?.stop()
    this.sound?.stop()
    this.controls = driving ? listenToKeys(this.indicate) : null
    this.sound = driving ? new DrivingSound() : null
  }

  private readonly indicate = (side: 'left' | 'right') => {
    if (!useSim.getState().assisted) flick(this.trip.stalk, side, this.trip.car.heading)
  }

  private placeCar() {
    const { place } = this
    const { shown } = this.trip
    place.position.set(shown.x, calm.matches ? 0 : shown.lift, shown.z)
    if (calm.matches) place.rotation.set(0, shown.heading, 0, 'YXZ')
    else place.rotation.set(shown.pitch, shown.heading, shown.roll, 'YXZ')
    place.updateMatrixWorld()
  }

  private moveControls(seconds: number) {
    const { car, stalk } = this.trip
    const { hinges } = this.cockpit
    hinges.steering.turnBy(car.wheels * STEERING_RATIO)
    hinges.accelerator.turn(car.accelerator)
    hinges.brake.turn(car.footbrake)
    hinges.speedometer.turn(Math.abs(car.speed) / MPH / SPEEDOMETER_MPH)
    const revs = revsAt(car.speed, car.accelerator)
    this.revs += (revs - this.revs) * (1 - Math.exp(-NEEDLE_RATE * seconds))
    hinges.revs.turn(this.revs / REV_COUNTER_REVS)
    hinges.stalk.turn(stalk.on === 'off' ? 0 : stalk.on === 'left' ? 1 : -1)
  }

  private setLamps() {
    const { car, cockpit, sound } = this
    const { on } = this.trip.stalk
    if (on !== this.indicator) {
      this.indicator = on
      car.setLight('indicator-left', on === 'left' ? 'blink' : 'off')
      car.setLight('indicator-right', on === 'right' ? 'blink' : 'off')
      cockpit.pointArrow(on)
      car.setLight('dash-indicator', on === 'off' ? 'off' : 'blink')
    }
    const lit = cockpit.indicatorLit
    if (lit !== this.lampLit) sound?.tick(lit)
    this.lampLit = lit
    const braking = this.trip.car.footbrake > 0
    if (braking !== this.braking) car.setLight('brake', braking ? 'on' : 'off')
    this.braking = braking
  }

  /** Writes to the store what the screen needs, and only when it changed. */
  private tell(state: ReturnType<typeof useSim.getState>) {
    const { phase, ready, mph, indicator, stage, signals } = state
    const { car, course, lights } = this.trip
    if (this.frames++ === WARM_UP && !ready) useSim.setState({ ready: true })
    const speed = Math.round(Math.abs(car.speed) / MPH)
    if (speed !== mph) useSim.setState({ mph: speed })
    if (this.indicator !== indicator) useSim.setState({ indicator: this.indicator })
    if (phase !== 'driving') return
    const { x, z } = signalsOf(lights)
    if (x !== signals.x || z !== signals.z) useSim.setState({ signals: { x, z } })
    const round = roundOf(this.trip)
    if (round !== state.round) useSim.setState({ round })
    if (course.stage !== stage) useSim.setState({ stage: course.stage })
    if (course.result) useSim.setState({ result: course.result, phase: 'done' })
  }

  stop() {
    this.listen(false)
    this.head.stop()
    this.cockpit.group.removeFromParent()
    this.behind?.camera.removeFromParent()
    this.cockpit.dispose()
    this.behind?.dispose()
    useSim.setState({ ready: false })
  }
}
