/** A finger that moved further than this is turning the car, not tapping it. */
const SLOP_PIXELS = 10

/** Tells a tap from a drag. Positions are in screen pixels, so walking about does not count as moving. */
export class Finger {
  private startX = 0
  private startY = 0
  private x = 0
  private y = 0
  private down = false
  private dragging = false

  press(x: number, y: number) {
    this.startX = this.x = x
    this.startY = this.y = y
    this.down = true
    this.dragging = false
  }

  /** Returns how far a drag moved sideways since the last call. */
  move(x: number, y: number): number {
    if (!this.down) return 0
    this.dragging ||= Math.hypot(x - this.startX, y - this.startY) > SLOP_PIXELS
    const sideways = this.dragging ? x - this.x : 0
    this.x = x
    this.y = y
    return sideways
  }

  /** Returns where the finger tapped, or null after a drag. */
  lift(): { x: number; y: number } | null {
    const tapped = this.down && !this.dragging
    this.down = false
    return tapped ? { x: this.x, y: this.y } : null
  }
}
