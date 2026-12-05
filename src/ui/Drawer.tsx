import { useEffect, type ReactNode } from 'react'
import { Button } from './Button'

export type DrawerSide = 'right' | 'left' | 'bottom'

export interface DrawerProps {
  readonly open: boolean
  readonly title: string
  readonly onClose: () => void
  readonly side?: DrawerSide
  readonly width?: 'default' | 'wide'
  readonly backdrop?: boolean
  readonly ariaLabel?: string
  readonly children: ReactNode
}

// Shared slide-out drawer (right, left, or bottom sheet) with consistent header and close button
export function Drawer({
  open,
  title,
  onClose,
  side = 'right',
  width = 'default',
  backdrop = false,
  ariaLabel,
  children,
}: DrawerProps) {
  // Allow dismissing open drawers with Escape
  useEffect(() => {
    if (!open) {
      return
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) {
    return null
  }

  const classes = [
    'ui-drawer',
    side !== 'right' ? `ui-drawer-${side}` : '',
    width === 'wide' ? 'ui-drawer-wide' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const panel = (
    <aside
      className={classes}
      aria-label={ariaLabel ?? title}
      onClick={(e) => {
        e.stopPropagation()
      }}
    >
      <div className="ui-drawer-header">
        <h2>{title}</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
      {children}
    </aside>
  )

  if (backdrop) {
    return (
      <div className="ui-drawer-backdrop" onClick={onClose}>
        {panel}
      </div>
    )
  }

  return panel
}
