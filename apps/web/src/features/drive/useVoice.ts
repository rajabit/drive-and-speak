import { line } from '@ds/content'
import { useEffect, useRef, useState } from 'react'
import { playLine, stopLine } from '../../audio/playLine'

type Request = {
  lineId: string
  /** Changes when the line should be said again, even if it is the same line. */
  key: string
}

/** Time to read a subtitle with its translation, which can take longer than hearing it. */
const readingTime = (text: string) => 1200 + text.length * 45
/** Some browsers never report the end of a line. The test must not get stuck on one. */
const longestTime = (text: string) => 8000 + text.length * 160

/**
 * Says a line and reports when it is over. Pausing stops it; carrying on starts
 * it again, because half a sentence is no use to a learner.
 */
export function useVoice(
  request: Request | null,
  { paused, subtitled, onEnded }: { paused: boolean; subtitled: boolean; onEnded(): void },
): boolean {
  const [speaking, setSpeaking] = useState(false)
  const ended = useRef(onEnded)
  useEffect(() => {
    ended.current = onEnded
  })
  const { lineId, key } = request ?? {}

  // A new `key` says the line again
  useEffect(() => {
    if (!lineId || paused) return
    const { text } = line(lineId)
    let live = true
    const finish = () => {
      if (!live) return
      live = false
      setSpeaking(false)
      ended.current()
    }
    setSpeaking(true)
    const limit = setTimeout(finish, longestTime(text))
    let reading: ReturnType<typeof setTimeout> | undefined
    const read = new Promise<void>((resolve) => {
      reading = setTimeout(resolve, subtitled ? readingTime(text) : 0)
    })
    const heard = playLine(lineId).then(() => {
      if (live) setSpeaking(false)
    })
    Promise.all([heard, read]).then(finish)
    return () => {
      live = false
      clearTimeout(limit)
      clearTimeout(reading)
      stopLine()
      setSpeaking(false)
    }
  }, [lineId, key, paused, subtitled])

  return speaking
}
