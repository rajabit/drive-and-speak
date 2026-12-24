/** A timer that can be held still while the page is hidden. */
export class Countdown {
  private timer: ReturnType<typeof setTimeout> | undefined
  private startedAt = 0
  private done = false

  constructor(
    private left: number,
    private readonly onDone: () => void,
  ) {}

  run() {
    if (this.done || this.timer !== undefined) return
    this.startedAt = Date.now()
    this.timer = setTimeout(() => {
      this.done = true
      this.onDone()
    }, this.left)
  }

  hold() {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
    this.left = Math.max(0, this.left - (Date.now() - this.startedAt))
  }
}
