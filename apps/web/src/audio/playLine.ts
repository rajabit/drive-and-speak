import { audioUrl, line } from '@ds/content'
import { player } from './player'

let current: { stop(): void } | null = null

export function stopLine() {
  current?.stop()
  current = null
}

/**
 * Says one line and resolves when it ends or is stopped. Until a line has its
 * recording, the browser's own British voice stands in.
 */
export function playLine(lineId: string, options: { rate?: number } = {}): Promise<void> {
  stopLine()
  const rate = options.rate ?? 1
  return new Promise((resolve) => {
    const audio = player()
    let finished = false
    const finish = () => {
      finished = true
      resolve()
    }
    audio.src = audioUrl(lineId)
    // Setting the source puts the speed back to normal.
    audio.playbackRate = rate
    audio.onended = finish
    audio.onerror = () => {
      if (!finished) speak(line(lineId).text, rate, finish)
    }
    current = {
      stop() {
        audio.pause()
        finish()
      },
    }
    // A missing file is handled by onerror; this catches autoplay being blocked.
    audio.play().catch((error: DOMException) => {
      if (error.name === 'NotAllowedError') finish()
    })
  })
}

function speak(text: string, rate: number, finish: () => void) {
  if (!('speechSynthesis' in window)) return finish()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-GB'
  utterance.rate = rate
  utterance.onend = finish
  utterance.onerror = finish
  current = {
    stop() {
      speechSynthesis.cancel()
      finish()
    },
  }
  speechSynthesis.speak(utterance)
}
