import { API_PORT } from './settings'

/** A real key would cost money and send recordings out, so refuse to run against one. */
export default async function () {
  const health = await (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).json()
  if (health.speech !== 'fake') throw new Error('The test API must give made-up scores')
}
