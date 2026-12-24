import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Bounds memory and the file: past this, no new address gets a token today. */
export const MAX_ADDRESSES = 10_000

type State = {
  day: string
  total: number
  visitors: Map<string, number>
  addresses: Map<string, number>
}

const empty = (day: string): State => ({ day, total: 0, visitors: new Map(), addresses: new Map() })

/**
 * Today's counts (days are UTC). Every change is written before it is acted on.
 * Visitor entries cannot outnumber the total cap, so they need no bound of their own.
 */
export function createCounters(file: string | null, now: () => number) {
  const today = () => new Date(now()).toISOString().slice(0, 10)
  let state = (file && load(file)) || empty(today())

  function current() {
    if (state.day !== today()) state = empty(today())
    return state
  }

  function save() {
    if (!file) return
    const { day, total, visitors, addresses } = state
    const json = JSON.stringify({
      day,
      total,
      visitors: Object.fromEntries(visitors),
      addresses: Object.fromEntries(addresses),
    })
    // Renamed into place so a crash never leaves half a file.
    writeFileSync(`${file}.tmp`, json)
    renameSync(`${file}.tmp`, file)
  }

  if (file) {
    // Fail at start, not at the first learner, if the counts cannot be kept.
    mkdirSync(dirname(file), { recursive: true })
    save()
  }

  return { current, save }
}

function load(file: string): State | null {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
  // A damaged file must not silently reset the cap on the bill.
  try {
    const data = JSON.parse(text)
    if (typeof data.day !== 'string' || !Number.isInteger(data.total)) throw new Error()
    return {
      day: data.day,
      total: data.total,
      visitors: new Map(Object.entries<number>(data.visitors)),
      addresses: new Map(Object.entries<number>(data.addresses)),
    }
  } catch {
    throw new Error(`${file} is damaged. Delete it to start today's counts again.`)
  }
}
