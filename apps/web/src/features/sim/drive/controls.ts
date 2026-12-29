import type { Input } from './physics'

type Held = 'go' | 'back' | 'left' | 'right' | 'look-left' | 'look-right'

const HOLD: Record<string, Held> = {
  ArrowUp: 'go',
  KeyW: 'go',
  ArrowDown: 'back',
  KeyS: 'back',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  // The keyboard's way to look both ways at the junction.
  KeyZ: 'look-left',
  KeyC: 'look-right',
}
/**
 * The letter printed on the key, as the start screen names it: on a French keyboard Q is where
 * others have A. A keyboard with no Latin letters goes by the place of the key.
 */
const nameOf = ({ key, code }: KeyboardEvent) =>
  /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : code

const FLICK: Record<string, 'left' | 'right'> = { KeyQ: 'left', KeyE: 'right' }

/** Things that use letters or arrow keys themselves. A button does not. */
const USES_KEYS =
  'input, textarea, select, audio, video, [contenteditable], [role=slider], [role=radio], [role=tab], [role=menuitem], [role=option], [role=textbox]'

export type Controls = {
  /** What the learner holds down now. Always the same object. */
  input: Input
  /** Where the learner turns their head by keyboard: 1 is left, -1 is right. */
  look: number
  stop(): void
}

/** Listens until `stop`. `onIndicator` is told when Q or E is pressed. */
export function listenToKeys(onIndicator: (side: 'left' | 'right') => void): Controls {
  // By key, not by action, so letting go of A does nothing while the left arrow is still down.
  const down = new Map<string, Held>()
  const controls: Controls = { input: { go: 0, brake: 0, steer: 0 }, look: 0, stop }

  function read() {
    const held = new Set(down.values())
    const is = (name: Held) => Number(held.has(name))
    controls.input.go = is('go')
    controls.input.brake = is('back')
    controls.input.steer = is('left') - is('right')
    controls.look = is('look-left') - is('look-right')
  }
  function press(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.target instanceof Element && event.target.closest(USES_KEYS)) return
    const name = nameOf(event)
    const side = FLICK[name]
    if (side && !event.repeat) onIndicator(side)
    const held = HOLD[name]
    if (!held) return
    // The arrow keys would scroll the page as well.
    event.preventDefault()
    down.set(event.code, held)
    read()
  }
  function release(event: KeyboardEvent) {
    down.delete(event.code)
    read()
  }
  // The browser does not say when a key is let go in another window.
  function releaseAll() {
    down.clear()
    read()
  }
  function stop() {
    releaseAll()
    window.removeEventListener('keydown', press)
    window.removeEventListener('keyup', release)
    window.removeEventListener('blur', releaseAll)
    document.removeEventListener('visibilitychange', releaseAll)
  }
  window.addEventListener('keydown', press)
  window.addEventListener('keyup', release)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('visibilitychange', releaseAll)
  return controls
}
