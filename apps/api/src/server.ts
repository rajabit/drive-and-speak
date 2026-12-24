import { serve } from '@hono/node-server'
import { createApp } from './app'
import { speechFromEnv } from './speech'

const port = Number(process.env.API_PORT ?? 8790)
const speech = speechFromEnv(process.env)
// Loopback only: the web server passes /api requests on.
serve({ fetch: createApp(speech).fetch, port, hostname: '127.0.0.1' }, () =>
  console.log(`API on http://127.0.0.1:${port} (${speech.kind} speech scores)`),
)
