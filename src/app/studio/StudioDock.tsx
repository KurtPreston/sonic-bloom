import 'dockview-react/dist/styles/dockview.css'
import {
  DockviewReact,
  themeAbyss,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewPanelProps,
} from 'dockview-react'
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'

export type StudioPanelId = 'library' | 'arrangement' | 'rack' | 'editor' | 'preview'

const PANEL_IDS: readonly StudioPanelId[] = ['library', 'arrangement', 'rack', 'editor', 'preview']
const LAYOUT_STORAGE_KEY = 'sonic-bloom.studio.layout.v1'

type StudioPanelContent = Readonly<Record<StudioPanelId, ReactNode>>

// Panel contents flow through context so dockview's portals always render the latest props
const StudioPanelContext = createContext<StudioPanelContent | null>(null)

function StudioPanel({ params }: IDockviewPanelProps<{ panel: StudioPanelId }>) {
  const content = useContext(StudioPanelContext)
  return <div className={`studio-dock-panel studio-dock-panel-${params.panel}`}>{content?.[params.panel]}</div>
}

const PANEL_COMPONENTS = { studio: StudioPanel }

// Library left, Arrangement + Rack tabs center, Preview right, Clip Editor along the bottom
export function applyDefaultStudioLayout(api: DockviewApi): void {
  api.clear()
  const add = (id: StudioPanelId, title: string, extra: Record<string, unknown> = {}) =>
    api.addPanel({ id, title, component: 'studio', params: { panel: id }, ...extra })
  add('arrangement', 'Arrangement')
  add('rack', 'Rack', { position: { referencePanel: 'arrangement', direction: 'within' }, inactive: true })
  add('library', 'Clip Library', { position: { referencePanel: 'arrangement', direction: 'left' }, initialWidth: 230 })
  add('preview', 'Game Preview', { position: { referencePanel: 'arrangement', direction: 'right' }, initialWidth: 380 })
  add('editor', 'Clip Editor', { position: { direction: 'below' }, initialHeight: 300 })
  api.getPanel('arrangement')?.api.setActive()
}

// Restore a saved layout, falling back to the default when it's missing or stale
function restoreLayout(api: DockviewApi): void {
  try {
    const saved = localStorage.getItem(LAYOUT_STORAGE_KEY)
    if (saved) {
      api.fromJSON(JSON.parse(saved))
      if (PANEL_IDS.every((id) => api.getPanel(id))) {
        return
      }
    }
  } catch {
    // Corrupt or incompatible layout; rebuild the default below
  }
  applyDefaultStudioLayout(api)
}

interface StudioDockProps {
  readonly panels: StudioPanelContent
  readonly titles?: Partial<Record<StudioPanelId, string>>
  readonly onReady?: (api: DockviewApi) => void
}

// Movable, resizable Studio workspace; the layout persists in localStorage
export function StudioDock({ panels, titles, onReady }: StudioDockProps) {
  const apiRef = useRef<DockviewApi | null>(null)

  const handleReady = (event: DockviewReadyEvent) => {
    apiRef.current = event.api
    restoreLayout(event.api)
    event.api.onDidLayoutChange(() => {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(event.api.toJSON()))
    })
    onReady?.(event.api)
  }

  // Keep dynamic tab titles (e.g. instrument count) current
  useEffect(() => {
    for (const [id, title] of Object.entries(titles ?? {})) {
      const panel = apiRef.current?.getPanel(id)
      if (panel && title && panel.title !== title) {
        panel.api.setTitle(title)
      }
    }
  })

  return (
    <StudioPanelContext.Provider value={panels}>
      <DockviewReact
        className="studio-dock"
        theme={themeAbyss}
        components={PANEL_COMPONENTS}
        onReady={handleReady}
      />
    </StudioPanelContext.Provider>
  )
}
