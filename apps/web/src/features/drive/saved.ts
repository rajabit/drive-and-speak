import { clips, lines } from '@ds/content'
import type { DriveMode } from '@ds/contracts'
import { canResume, type DriveContent, type Run } from './engine/run'

const RUN_KEY = 'ds-drive-run'
const ASKED_KEY = 'ds-drive-asked'
/** Few enough that there is always a question of each kind left to ask. */
const REMEMBERED_QUESTIONS = 10

export type SavedRun = { mode: DriveMode; run: Run }

// Storage can be blocked, for example in a private window. A test then cannot be resumed later.
function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
/** False when a run would be gone after leaving the page. */
export const canSaveRuns = () => write('ds-drive-probe', 0)

export function savedRun(content: DriveContent): SavedRun | null {
  const saved = read<SavedRun>(RUN_KEY)
  try {
    return saved && canResume(saved.run, content) && isKnown(saved.run) ? saved : null
  } catch {
    // Saved by another version of the app, in a shape this one does not know.
    return null
  }
}
const isKnown = ({ lineId, clip }: Run) =>
  (lineId === null || lines.has(lineId)) && (clip === null || clips.has(clip.id))

export const saveRun = (saved: SavedRun | null) => write(RUN_KEY, saved)

export const askedQuestions = () => read<string[]>(ASKED_KEY) ?? []
export const saveAskedQuestions = (ids: string[]) =>
  write(ASKED_KEY, ids.slice(-REMEMBERED_QUESTIONS))
