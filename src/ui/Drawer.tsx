import type { ReactNode } from 'react'
import { Button } from './Button'

export interface DrawerProps {
  readonly open: boolean
  readonly title: string
  readonly onClose: () => void
  readonly width?: 'default' | 'wide'
  readonly backdrop?: boolean
  readonly ariaLabel?: string
  readonly children: ReactNode
}

// Shared right-edge slide-out drawer with consistent header, close button, and optional backdrop
export function Drawer({
  open,
  title,
  onClose,
  width = 'default',
  backdrop = false,
  ariaLabel,
  children,
}: DrawerProps) {
  if (!open) {
    return null
  }

  const panel = (
    <aside
      className={`ui-drawer${width === 'wide' ? ' ui-drawer-wide' : ''}`}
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
