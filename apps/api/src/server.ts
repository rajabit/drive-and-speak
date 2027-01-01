import { serve } from '@hono/node-server'
import { accountsFromEnv } from './accounts/config'
import { createLingua } from './accounts/lingua'
import { createApp } from './app'
import { configFromEnv, createLimits } from './limits'
import { speechFromEnv } from './speech'

const port = Number(process.env.API_PORT ?? 8790)
// Loopback unless a container says otherwise: the web server passes /api requests on.
const hostname = process.env.API_HOST ?? '127.0.0.1'
const speech = speechFromEnv(process.env)
// Before the limits, which write to the file that a version still running may use.
const lingua = speech.kind === 'live' ? createLingua(accountsFromEnv(process.env)) : null
const app = createApp(speech, createLimits(configFromEnv()), lingua)
serve({ fetch: app.fetch, port, hostname }, () =>
  console.log(`API on http://${hostname}:${port} (speech scores: ${speech.by})`),
)
