let shared: HTMLAudioElement | null = null

/**
 * One player for every line. iPhones play sound only through a player that a tap has touched, and
 * the examiner speaks seconds after the last tap, so a new player for each line would stay silent.
 */
export function player() {
  shared ??= new Audio()
  return shared
}

/** Call once, when the app starts: the first tap or key press anywhere makes the player ready. */
export function unlockSound() {
  const events = ['click', 'keydown'] as const
  const unlock = () => {
    for (const event of events) removeEventListener(event, unlock, true)
    if (player().paused) player().load()
  }
  for (const event of events) addEventListener(event, unlock, true)
}
