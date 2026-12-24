import { defineConfig } from '@playwright/test'
import { API_PORT, DESKTOP, PHONE, WEB_PORT } from './support/settings'

/** Empty, so no key from a `.env` file or the shell is ever used: scores are made up. */
const NO_KEYS = {
  GEMINI_API_KEY: '',
  SPEECH_CONFIG_FILE: '',
  SPEECHSUPER_APP: '',
  SPEECHSUPER_SECRET: '',
}
const PLENTY = '100000'

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results',
  fullyParallel: true,
  // More GPU browsers at once and the street picture sometimes never appears.
  workers: 3,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  globalSetup: './support/fake-speech.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath: '/usr/bin/chromium',
      args: [
        '--enable-gpu',
        '--use-angle=gl-egl',
        '--ignore-gpu-blocklist',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        '--mute-audio',
      ],
    },
  },
  projects: [
    { name: 'phone', use: PHONE },
    // Only the layout differs on a wide screen, so only the tests tagged for it run again.
    { name: 'desktop', use: DESKTOP, grep: /@wide/ },
  ],
  webServer: [
    {
      // Without the package's own script, which would read apps/api/.env.
      command: 'node_modules/.bin/tsx src/server.ts',
      cwd: '../apps/api',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        ...NO_KEYS,
        API_PORT: String(API_PORT),
        VISITOR_DAILY_LIMIT: PLENTY,
        TOTAL_DAILY_LIMIT: PLENTY,
        SESSIONS_PER_ADDRESS_DAILY: PLENTY,
        LIMITS_FILE: '.cache/e2e-limits.json',
      },
    },
    {
      // Also beside a `pnpm dev` of this same folder, which Vite otherwise refuses.
      command: 'node ../../tools/copy-basis.mjs && node_modules/.bin/vite --bypass-lock',
      cwd: '../apps/web',
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      env: { WEB_PORT: String(WEB_PORT), API_PORT: String(API_PORT) },
    },
  ],
})
