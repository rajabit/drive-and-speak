import { serve } from '@hono/node-server'
import { createApp } from './app'
import { speechFromEnv } from './speech'

const port = Number(process.env.API_PORT ?? 8790)
// Loopback unless a container says otherwise: the web server passes /api requests on.
const hostname = process.env.API_HOST ?? '127.0.0.1'
const speech = speechFromEnv(process.env)
serve({ fetch: createApp(speech).fetch, port, hostname }, () =>
  console.log(`API on http://${hostname}:${port} (${speech.kind} speech scores)`),
)
