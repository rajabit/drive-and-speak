// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { type Controls, listenToKeys } from './controls'

let controls: Controls
const flicked = vi.fn()
beforeEach(() => {
  controls = listenToKeys(flicked)
})
afterEach(() => {
  controls.stop()
  document.body.innerHTML = ''
  flicked.mockClear()
})

function key(
  type: 'keydown' | 'keyup',
  code: string,
  target: EventTarget = document.body,
  key = '',
) {
  const event = new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

it('drives with the arrow keys and with W, A, S and D', () => {
  key('keydown', 'ArrowUp')
  key('keydown', 'KeyA')
  expect(controls.input).toEqual({ go: 1, brake: 0, steer: 1 })
  key('keydown', 'ArrowLeft')
  key('keyup', 'KeyA')
  expect(controls.input.steer).toBe(1)
  key('keyup', 'ArrowUp')
  key('keydown', 'KeyS')
  expect(controls.input).toEqual({ go: 0, brake: 1, steer: 1 })
})

it('lets go of everything when the window loses the keyboard', () => {
  key('keydown', 'ArrowUp')
  window.dispatchEvent(new Event('blur'))
  expect(controls.input.go).toBe(0)
})

it('leaves keys to a field, but still drives with the start button in focus', () => {
  document.body.innerHTML = '<input /><button>Start</button>'
  const [field, button] = [...document.body.children] as [Element, Element]
  expect(key('keydown', 'ArrowUp', field).defaultPrevented).toBe(false)
  expect(controls.input.go).toBe(0)
  key('keydown', 'ArrowUp', button)
  expect(controls.input.go).toBe(1)
})

it('never takes Tab, Enter or Space', () => {
  for (const code of ['Tab', 'Enter', 'Space'])
    expect(key('keydown', code).defaultPrevented).toBe(false)
})

it('indicates with Q and E', () => {
  key('keydown', 'KeyQ')
  key('keydown', 'KeyE')
  expect(flicked.mock.calls).toEqual([['left'], ['right']])
})

it('goes by the letter on the key, on a French keyboard too', () => {
  // A and Q, and W and Z, have changed places.
  key('keydown', 'KeyA', document.body, 'q')
  expect(flicked).toHaveBeenLastCalledWith('left')
  expect(controls.input.steer).toBe(0)
  key('keydown', 'KeyQ', document.body, 'A')
  expect(controls.input.steer).toBe(1)
  key('keyup', 'KeyQ', document.body, 'a')
  expect(controls.input.steer).toBe(0)
  key('keydown', 'KeyW', document.body, 'z')
  expect(controls.look).toBe(1)
})

it('goes by the place of the key where there are no Latin letters', () => {
  key('keydown', 'KeyW', document.body, 'ص')
  expect(controls.input.go).toBe(1)
})
