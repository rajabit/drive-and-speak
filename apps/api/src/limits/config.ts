import { join } from 'node:path'

export type LimitsConfig = {
  /** Scored recordings per day for everyone together: the cap on the bill. */
  totalDaily: number
  maxConcurrent: number
  /** Where the count survives a restart; null keeps it in memory only. */
  file: string | null
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): LimitsConfig {
  const number = (name: string, fallback: number, min: number) => {
    const text = env[name]
    if (text === undefined || text === '') return fallback
    const value = Number(text)
    if (!Number.isInteger(value) || value < min)
      throw new Error(`${name} must be a whole number of at least ${min}`)
    return value
  }

  return {
    totalDaily: number('TOTAL_DAILY_LIMIT', 2000, 0),
    maxConcurrent: number('MAX_CONCURRENT_SCORING', 8, 1),
    file: env.LIMITS_FILE || join(import.meta.dirname, '../../.cache/limits.json'),
  }
}
