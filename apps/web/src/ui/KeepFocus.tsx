import { type ReactNode, useEffect, useRef } from 'react'

type Props = {
  /** Read out when the keyboard lands here. */
  label: string
  /** A new value means new content: the keyboard then starts again from the top of the panel. */
  step?: string
  className?: string
  children: ReactNode
}

/**
 * Buttons here come and go. When the one just pressed goes away, the browser would put the keyboard
 * back at the top of the page; this keeps it in the panel.
 */
export function KeepFocus({ label, step, className = '', children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const inside = useRef(false)
  const lastStep = useRef(step)
  useEffect(() => {
    const isNew = lastStep.current !== step
    lastStep.current = step
    if (inside.current && (isNew || document.activeElement === document.body))
      box.current?.focus({ preventScroll: true })
  })
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields
    <div
      ref={box}
      role="group"
      aria-label={label}
      tabIndex={-1}
      onFocus={() => {
        inside.current = true
      }}
      onBlur={() => {
        inside.current = false
      }}
      className={`outline-none ${className}`}
    >
      {children}
    </div>
  )
}
