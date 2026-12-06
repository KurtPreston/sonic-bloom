import type { ReactNode } from 'react'
import { Button, Drawer, SegmentedControl, type SegmentedOption } from '../../ui'

export type TabletStudioTab = 'arrangement' | 'rack' | 'preview'

interface StudioTabletWorkspaceProps {
  readonly activeTab: TabletStudioTab
  readonly instrumentCount: number
  readonly armedClipName: string | null
  readonly hasSelectedClip: boolean
  readonly libraryOpen: boolean
  readonly editorOpen: boolean
  readonly onChangeTab: (tab: TabletStudioTab) => void
  readonly onOpenLibrary: () => void
  readonly onCloseLibrary: () => void
  readonly onToggleEditor: () => void
  readonly onCloseEditor: () => void
  readonly library: ReactNode
  readonly arrangement: ReactNode
  readonly rack: ReactNode
  readonly editor: ReactNode
  readonly preview: ReactNode
}

// Touch-friendly Studio layout: full-width active view, left Clip Library drawer, and bottom Clip Editor sheet
export function StudioTabletWorkspace({
  activeTab,
  instrumentCount,
  armedClipName,
  hasSelectedClip,
  libraryOpen,
  editorOpen,
  onChangeTab,
  onOpenLibrary,
  onCloseLibrary,
  onToggleEditor,
  onCloseEditor,
  library,
  arrangement,
  rack,
  editor,
  preview,
}: StudioTabletWorkspaceProps) {
  const tabOptions: readonly SegmentedOption<TabletStudioTab>[] = [
    { value: 'arrangement', label: 'Arrangement' },
    { value: 'rack', label: `Rack (${instrumentCount})` },
    { value: 'preview', label: 'Preview' },
  ]

  return (
    <div className="studio-tablet-workspace">
      {/* Compact tablet navigation bar: Clip Library trigger, view tabs, and Clip Editor toggle */}
      <div className="studio-tablet-bar">
        <Button
          size="sm"
          variant={libraryOpen || armedClipName ? 'active' : 'default'}
          onClick={onOpenLibrary}
        >
          {armedClipName ? `Clips: ${armedClipName}` : 'Clips'}
        </Button>

        <SegmentedControl
          role="tablist"
          size="sm"
          ariaLabel="Studio workspace view"
          options={tabOptions}
          value={activeTab}
          onChange={onChangeTab}
        />

        <Button
          size="sm"
          variant={editorOpen ? 'active' : 'primary'}
          disabled={!hasSelectedClip}
          onClick={onToggleEditor}
        >
          {editorOpen ? 'Hide Editor' : 'Edit Clip'}
        </Button>
      </div>

      {/* Full-width active panel */}
      <div className="studio-tablet-main">
        {activeTab === 'arrangement' && arrangement}
        {activeTab === 'rack' && <div className="studio-dock-panel studio-dock-panel-rack">{rack}</div>}
        {activeTab === 'preview' && <div className="studio-dock-panel">{preview}</div>}
      </div>

      {/* Left slide-over Clip Library drawer */}
      <Drawer
        open={libraryOpen}
        side="left"
        backdrop
        title="Clip Library"
        onClose={onCloseLibrary}
      >
        <div className="studio-tablet-drawer-body">{library}</div>
      </Drawer>

      {/* Bottom sheet Clip Editor drawer */}
      <Drawer
        open={editorOpen && hasSelectedClip}
        side="bottom"
        backdrop
        title="Clip Editor"
        onClose={onCloseEditor}
      >
        <div className="studio-tablet-editor-body">{editor}</div>
      </Drawer>
    </div>
  )
}
