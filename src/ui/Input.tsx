import type { InputHTMLAttributes } from 'react'
import type { ControlSize } from './Select'

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  readonly size?: ControlSize
}

// Shared rounded-rect text/number input matching Button and Select heights
export function Input({ size = 'md', className, ...rest }: InputProps) {
  const classes = ['ui-input', `ui-input-${size}`, className ?? '']
    .filter(Boolean)
    .join(' ')

  return <input className={classes} {...rest} />
}
