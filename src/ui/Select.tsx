import type { SelectHTMLAttributes } from 'react'

export type ControlSize = 'sm' | 'md'

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  readonly size?: ControlSize
}

// Shared rounded-rect dropdown control matching Button and Input heights
export function Select({ size = 'md', className, ...rest }: SelectProps) {
  const classes = ['ui-select', `ui-select-${size}`, className ?? '']
    .filter(Boolean)
    .join(' ')

  return <select className={classes} {...rest} />
}
