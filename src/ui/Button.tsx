import type { ButtonHTMLAttributes } from 'react'

export type ButtonVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'active'
  | 'danger'
  | 'ghost'

export type ButtonSize = 'xs' | 'sm' | 'md'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant
  readonly size?: ButtonSize
  readonly iconOnly?: boolean
}

// Standard rounded-rect action button used across toolbars, panels, drawers, and modals
export function Button({
  variant = 'default',
  size = 'md',
  iconOnly = false,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [
    'ui-btn',
    `ui-btn-${size}`,
    variant !== 'default' ? `ui-btn-${variant}` : '',
    iconOnly ? 'ui-btn-icon' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return <button type={type} className={classes} {...rest} />
}
