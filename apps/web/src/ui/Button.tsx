import type { ComponentProps } from 'react'

type Tone = 'main' | 'plain' | 'record'
type Props = ComponentProps<'button'> & { tone?: Tone }

const TONES = {
  main: 'bg-route text-white enabled:hover:bg-route-deep [a&]:hover:bg-route-deep',
  plain: 'bg-paint text-tarmac ring-2 ring-inset ring-tarmac enabled:hover:bg-overcast',
  record: 'bg-stop text-white enabled:hover:brightness-90',
}

/** The look of a button, for links that take the learner somewhere. */
export const buttonClass = (tone: Tone = 'main') =>
  `inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-plate px-5 py-2 text-center text-lg font-semibold leading-snug ${TONES[tone]}`

export function Button({ tone = 'main', className = '', type = 'button', ...props }: Props) {
  return (
    <button
      type={type}
      className={`${buttonClass(tone)} cursor-pointer disabled:cursor-default disabled:opacity-50 ${className}`}
      {...props}
    />
  )
}
