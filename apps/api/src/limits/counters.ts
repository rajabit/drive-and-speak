import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

type State = { day: string; total: number }

/** Today's count (days are UTC). Every change is written before it is acted on. */
export function createCounter(file: string | null, now: () => number) {
  const today = () => new Date(now()).toISOString().slice(0, 10)
  let state: State = (file && load(file)) || { day: today(), total: 0 }

  function current() {
    if (state.day !== today()) state = { day: today(), total: 0 }
    return state
  }

  function save() {
    if (!file) return
    // Renamed into place so a crash never leaves half a file.
    writeFileSync(`${file}.tmp`, JSON.stringify(state))
    renameSync(`${file}.tmp`, file)
  }

  if (file) {
    // Fail at start, not at the first learner, if the count cannot be kept.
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
    const { day, total } = JSON.parse(text)
    if (typeof day !== 'string' || !Number.isInteger(total)) throw new Error()
    return { day, total }
  } catch {
    throw new Error(`${file} is damaged. Delete it to start today's count again.`)
  }
}
