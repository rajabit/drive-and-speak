import { serve } from '@hono/node-server'
import { createApp } from './app'
import { fakeSpeech } from './speech/fake'

const port = Number(process.env.API_PORT ?? 8790)
// Loopback unless a container says otherwise: the web server passes /api requests on.
serve(
  { fetch: createApp(fakeSpeech).fetch, port, hostname: process.env.API_HOST ?? '127.0.0.1' },
  () => console.log(`API on http://127.0.0.1:${port} (${fakeSpeech.kind} speech scores)`),
)
