import type { ComponentProps } from 'react'

type Props = ComponentProps<'button'> & { tone?: 'main' | 'plain' | 'record' }

const TONES = {
  main: 'bg-route text-white hover:bg-route-deep',
  plain: 'bg-paint text-tarmac ring-2 ring-tarmac hover:bg-overcast',
  record: 'bg-stop text-white hover:brightness-90',
}

export function Button({ tone = 'main', className = '', type = 'button', ...props }: Props) {
  return (
    <button
      type={type}
      className={`min-h-12 rounded-plate px-5 py-2.5 text-lg font-semibold disabled:opacity-50 ${TONES[tone]} ${className}`}
      {...props}
    />
  )
}
