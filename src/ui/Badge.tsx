import type { ReactNode } from 'react'

export type BadgeTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warn'
  | 'danger'
  | 'accent'

export interface BadgeProps {
  readonly tone?: BadgeTone
  readonly size?: 'sm' | 'md'
  readonly className?: string
  readonly children: ReactNode
}

// Non-interactive pill badge for status labels, clip kinds, and callouts
export function Badge({
  tone = 'neutral',
  size = 'sm',
  className,
  children,
}: BadgeProps) {
  const classes = [
    'ui-badge',
    `ui-badge-${size}`,
    `ui-badge-${tone}`,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return <span className={classes}>{children}</span>
}
