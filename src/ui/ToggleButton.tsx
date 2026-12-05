import type { ButtonHTMLAttributes } from 'react'

export type ToggleTone = 'default' | 'ok' | 'warn' | 'danger'
export type ToggleSize = 'xs' | 'sm' | 'md'

export interface ToggleButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly active?: boolean
  readonly tone?: ToggleTone
  readonly size?: ToggleSize
}

// Pill-shaped button for binary toggles and top-bar status/panel triggers
export function ToggleButton({
  active,
  tone = 'default',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ToggleButtonProps) {
  const classes = [
    'ui-toggle',
    `ui-toggle-${size}`,
    active ? 'is-active' : '',
    tone !== 'default' ? `ui-toggle-${tone}` : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type={type}
      aria-pressed={active}
      className={classes}
      {...rest}
    />
  )
}
