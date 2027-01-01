import { speechSettings } from '../speech'

export type AccountsConfig = {
  /** Proves to the LinguaCulture app that this server is asking. */
  serviceKey: string
  /** The LinguaCulture app, as this server reaches it. */
  internalUrl: string
  /** The LinguaCulture website, as browsers reach it. */
  publicUrl: string
  secureCookie: boolean
}

const MIN_KEY_LENGTH = 32

/**
 * What is needed to charge speech to a learner's account. Live scores cost money, so without these
 * settings the server must not start; the error names all that is missing.
 */
export function accountsFromEnv(env: NodeJS.ProcessEnv): AccountsConfig {
  const problems: string[] = []
  const address = (name: string) => {
    const text = env[name]?.trim() ?? ''
    if (!URL.canParse(text) || !/^https?:/.test(text))
      problems.push(`${name} (an address that starts with http:// or https://)`)
    return text.replace(/\/+$/, '')
  }

  const serviceKey = speechSettings(env)('INTERNAL_SERVICE_KEY')
  if (serviceKey.length < MIN_KEY_LENGTH)
    problems.push(`INTERNAL_SERVICE_KEY (at least ${MIN_KEY_LENGTH} characters)`)
  const internalUrl = address('LINGUA_INTERNAL_URL')
  const publicUrl = address('LINGUA_PUBLIC_URL')
  if (problems.length > 0)
    throw new Error(`Live speech scores are charged to accounts. Set ${problems.join(', ')}.`)

  return { serviceKey, internalUrl, publicUrl, secureCookie: env.NODE_ENV === 'production' }
}
