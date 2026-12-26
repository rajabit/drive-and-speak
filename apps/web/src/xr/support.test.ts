import { expect, it } from 'vitest'
import { arSupportOf } from './support'

const android = (rest: string) => `Mozilla/5.0 (Linux; Android 16; Pixel 9) ${rest}`

it('says what would help each device to show the car in the room', () => {
  const chrome = android(
    'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36',
  )
  expect(arSupportOf(chrome, true)).toBe('ready')
  expect(arSupportOf(chrome, false)).toBe('no-ar-service')
  const firefox = 'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0'
  expect(arSupportOf(firefox, false)).toBe('use-chrome')
  expect(arSupportOf(android('SamsungBrowser/29.0 Chrome/136.0.0.0'), false)).toBe('use-chrome')
  const webKit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
  const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${webKit}`
  const safari = 'Version/26.0 Mobile/15E148 Safari/604.1'
  expect(arSupportOf(`${iphone} ${safari}`, false, true)).toBe('quick-look')
  expect(arSupportOf(`${iphone} Mobile/15E148`, false, true)).toBe('use-safari')
  expect(arSupportOf(`${iphone} ${safari}`, false, false)).toBe('use-safari')
  const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webKit} Version/26.0 Safari/605.1.15`
  expect(arSupportOf(mac, false, true)).toBe('quick-look') // an iPad
  expect(arSupportOf(mac, false, false)).toBe('needs-phone')
  expect(arSupportOf('Mozilla/5.0 (X11; Linux x86_64) Chrome/150.0.0.0', false)).toBe('needs-phone')
  expect(arSupportOf(android('OculusBrowser/40.0 Chrome/140.0'), true)).toBe('needs-phone')
})
