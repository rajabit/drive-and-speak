import { useLayoutEffect, useRef, useState } from 'react'
import type { Inset } from './camera'

/** Height of the buttons along the top. */
const TOP_ROW = 72

/** Measures how much of the screen the card and the buttons cover, so the car can move out of the way. */
export function useInset(cardAtSide: boolean) {
  const dock = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [inset, setInset] = useState<Inset>({ top: 0, left: 0, right: 0, bottom: 0 })
  useLayoutEffect(() => {
    const dockBox = dock.current
    const cardBox = card.current
    if (!dockBox || !cardBox) return
    const measure = () => {
      const { left, right, height } = cardBox.getBoundingClientRect()
      const covered = cardAtSide && height > 0
      const onLeft = left + right < innerWidth
      const next = {
        top: TOP_ROW,
        left: covered && onLeft ? right : 0,
        right: covered && !onLeft ? innerWidth - left : 0,
        bottom: dockBox.offsetHeight,
      }
      setInset((now) =>
        now.left === next.left && now.right === next.right && now.bottom === next.bottom
          ? now
          : next,
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(dockBox)
    observer.observe(cardBox)
    return () => observer.disconnect()
  }, [cardAtSide])
  return { inset, dock, card }
}
