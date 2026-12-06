import type { DockviewApi } from 'dockview-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import {
  KEY_TONICS,
  MUSICAL_MODES,
  isRepoSong,
  type AuditionTarget,
  type KeyTonic,
  type MusicalMode,
  type SongClip,
  type SongProject,
  type StudioSongEntry,
} from '../../song'
import { Button, Input, Select, ToggleButton } from '../../ui'
import { ArrangementView } from './ArrangementView'
import { ClipEditor } from './ClipEditor'
import { ClipLibraryPanel } from './ClipLibraryPanel'
import { createCustomClip, type CustomClipKind } from './customClips'
import { RackView } from './RackView'
import { StudioDock, applyDefaultStudioLayout } from './StudioDock'
import {
  StudioTabletWorkspace,
  type TabletStudioTab,
} from './StudioTabletWorkspace'
import { useStudioLayoutMode } from './useStudioLayoutMode'
import { useStudioShortcuts } from './useStudioShortcuts'

interface StudioViewProps {
  readonly project: SongProject
  readonly entries: readonly StudioSongEntry[]
  readonly hasUnsavedChanges: boolean
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly auditioning: boolean
  readonly playheadMeasure: number | null
  readonly onSelectSong: (songId: string) => void
  readonly onChangeProject: (next: SongProject) => void
  readonly onUndo: () => void
  readonly onRedo: () => void
  readonly onSaveSong: () => void
  readonly onNewSong: () => void
  readonly onCopySong: () => void
  readonly onDeleteSong: () => void
  readonly onToggleAudition: (target: AuditionTarget | null) => void
  readonly onSeekMeasure: (measure: number) => void
  readonly onPlayAsLevel: () => void
  // Rendered inside the Game Preview panel
  readonly previewPanel?: ReactNode
}

// Resolve the selected audition target against live project state so edits and undo/redo stay in sync
function resolveAuditionTarget(
  project: SongProject,
  target: AuditionTarget | null,
): AuditionTarget | null {
  if (!target) {
    return null
  }
  if (target.kind === 'phase') {
    const phase = project.phaseLane.find((p) => p.id === target.id)
    return phase
      ? {
          kind: 'phase',
          id: phase.id,
          startMeasure: phase.startMeasure,
          lengthMeasures: phase.lengthMeasures,
        }
      : null
  } else if (target.kind === 'chord') {
    const chord = project.chordLane.find((c) => c.id === target.id)
    return chord
      ? {
          kind: 'chord',
          id: chord.id,
          startMeasure: chord.startMeasure,
          lengthMeasures: chord.lengthMeasures,
        }
      : null
  } else if (target.kind === 'clip' && target.placementId && target.instrumentId) {
    const track = project.tracks.find((t) => t.instrumentId === target.instrumentId)
    const placement =
      track?.sequencerClips.find((p) => p.id === target.placementId) ??
      track?.controllerClips.find((p) => p.id === target.placementId)
    return placement
      ? {
          kind: 'clip',
          clipId: placement.clipId,
          placementId: placement.id,
          instrumentId: target.instrumentId,
          startMeasure: placement.startMeasure,
          lengthMeasures: placement.lengthMeasures,
        }
      : null
  } else if (target.kind === 'clip') {
    return project.clips.some((c) => c.id === target.clipId) ? target : null
  }
  return null
}

// Minimal /studio DAW combining Song Library, Preset Clip Browser, Arrangement, Rack, and Clip Editor
export function StudioView({
  project,
  entries,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  auditioning,
  playheadMeasure,
  onSelectSong,
  onChangeProject,
  onUndo,
  onRedo,
  onSaveSong,
  onNewSong,
  onCopySong,
  onDeleteSong,
  onToggleAudition,
  onSeekMeasure,
  onPlayAsLevel,
  previewPanel,
}: StudioViewProps) {
  const [armedClipId, setArmedClipId] = useState<string | null>(null)
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null)
  const [selectedAuditionTarget, setSelectedAuditionTarget] =
    useState<AuditionTarget | null>(null)
  const [clearSelectionTick, setClearSelectionTick] = useState(0)
  const [tabletTab, setTabletTab] = useState<TabletStudioTab>('arrangement')
  const [tabletLibraryOpen, setTabletLibraryOpen] = useState(false)
  const [tabletEditorOpen, setTabletEditorOpen] = useState(false)
  const { isTabletLayout, toggleLayoutMode } = useStudioLayoutMode()
  const dockApiRef = useRef<DockviewApi | null>(null)

  // Drop the selected target and tell the arrangement to clear its highlight
  const clearSelection = useCallback(() => {
    setSelectedAuditionTarget(null)
    setArmedClipId(null)
    setTabletEditorOpen(false)
    setClearSelectionTick((n) => n + 1)
  }, [])

  const readOnly = isRepoSong(project.id)
  const repoEntries = entries.filter((entry) => entry.readOnly)
  const userEntries = entries.filter((entry) => !entry.readOnly)

  const resolvedAuditionTarget = resolveAuditionTarget(
    project,
    selectedAuditionTarget,
  )
  const selectedClipTarget =
    resolvedAuditionTarget?.kind === 'clip' ? resolvedAuditionTarget : null
  const selectedClipId = selectedClipTarget?.clipId ?? null
  const selectedClip =
    project.clips.find((clip) => clip.id === selectedClipId) ?? null

  // Compute normalized 0..1 progress inside the open clip while playing
  let clipProgress: number | null = null
  if (selectedClip && playheadMeasure !== null) {
    const clipLen = Math.max(1, selectedClip.lengthMeasures)
    if (
      selectedClipTarget?.startMeasure !== undefined &&
      selectedClipTarget?.lengthMeasures !== undefined
    ) {
      const start = selectedClipTarget.startMeasure
      const end = start + selectedClipTarget.lengthMeasures
      if (playheadMeasure >= start && playheadMeasure < end) {
        clipProgress = ((playheadMeasure - start) % clipLen) / clipLen
      }
    } else {
      clipProgress = (playheadMeasure % clipLen) / clipLen
    }
  }

  useStudioShortcuts({
    project,
    readOnly,
    selectedAuditionTarget: resolvedAuditionTarget,
    onChangeProject,
    onUndo,
    onRedo,
    onToggleAudition,
    clearSelection,
  })

  const safeChangeProject = (next: SongProject) => {
    if (readOnly) {
      return
    }
    onChangeProject(next)
  }

  const updateClip = (nextClip: SongClip) => {
    safeChangeProject({
      ...project,
      clips: project.clips.map((c) => (c.id === nextClip.id ? nextClip : c)),
    })
  }

  const addCustomClip = (kind: CustomClipKind) => {
    if (readOnly) {
      return
    }
    const nextClip = createCustomClip(kind)
    safeChangeProject({ ...project, clips: [...project.clips, nextClip] })
    setArmedClipId(nextClip.id)
    setSelectedAuditionTarget({ kind: 'clip', clipId: nextClip.id })
    if (isTabletLayout) {
      setTabletLibraryOpen(false)
      setTabletEditorOpen(true)
    }
  }

  const armedClipName =
    armedClipId ? (project.clips.find((clip) => clip.id === armedClipId)?.name ?? null) : null

  const panels = {
    library: (
      <ClipLibraryPanel
        project={project}
        readOnly={readOnly}
        armedClipId={armedClipId}
        onArmClip={(clipId) => {
          const nextArmed = armedClipId === clipId ? null : clipId
          setArmedClipId(nextArmed)
          setSelectedAuditionTarget({ kind: 'clip', clipId })
          if (isTabletLayout && nextArmed) {
            setTabletLibraryOpen(false)
            setTabletTab('arrangement')
          }
        }}
        onDragClip={setDraggingClipId}
        onAddCustomClip={addCustomClip}
      />
    ),
    arrangement: (
      <ArrangementView
        project={project}
        readOnly={readOnly}
        armedClipId={armedClipId}
        draggingClipId={draggingClipId}
        selectedClipTarget={selectedClipTarget}
        clearSelectionTick={clearSelectionTick}
        playheadMeasure={playheadMeasure}
        onSelectAuditionTarget={(target) => setSelectedAuditionTarget(target)}
        onClearArmedClip={() => setArmedClipId(null)}
        onSeekMeasure={onSeekMeasure}
        onChangeProject={safeChangeProject}
      />
    ),
    rack: (
      <RackView
        project={project}
        readOnly={readOnly}
        onChangeProject={safeChangeProject}
      />
    ),
    editor: selectedClip ? (
      <ClipEditor
        clip={selectedClip}
        readOnly={readOnly}
        progress={clipProgress}
        onUpdateClip={updateClip}
        onClose={
          isTabletLayout
            ? () => setTabletEditorOpen(false)
            : clearSelection
        }
      />
    ) : (
      <div className="studio-dock-empty">
        Select a clip in the arrangement or library to edit it.
      </div>
    ),
    preview: previewPanel ?? <div className="studio-dock-empty">Game preview</div>,
  }

  return (
    <div
      className="studio-shell"
      data-touch-ui={isTabletLayout ? 'true' : undefined}
    >
      {/* Studio Song Library, Transport & View Toolbar */}
      <div className="studio-toolbar">
        <div className="studio-toolbar-group">
          <Select
            size="sm"
            className="studio-song-picker"
            aria-label="Select song"
            value={project.id}
            onChange={(e) => {
              setSelectedAuditionTarget(null)
              setClearSelectionTick((n) => n + 1)
              onSelectSong(e.target.value)
            }}
          >
            <optgroup label="Built-in (Read-only)">
              {repoEntries.map((entry) => (
                <option key={entry.project.id} value={entry.project.id}>
                  🔒 {entry.project.title}
                </option>
              ))}
            </optgroup>
            {userEntries.length > 0 && (
              <optgroup label="My Songs">
                {userEntries.map((entry) => (
                  <option key={entry.project.id} value={entry.project.id}>
                    {entry.project.title}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>

          <Button size="sm" onClick={onNewSong}>
            + New
          </Button>
          <Button size="sm" onClick={onCopySong}>
            Copy
          </Button>
          {!readOnly && (
            <>
              <Button
                size="sm"
                iconOnly
                title="Undo (Cmd/Ctrl+Z)"
                disabled={!canUndo}
                onClick={onUndo}
              >
                ↶
              </Button>
              <Button
                size="sm"
                iconOnly
                title="Redo (Cmd/Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={onRedo}
              >
                ↷
              </Button>
              <Button
                size="sm"
                variant={hasUnsavedChanges ? 'primary' : 'default'}
                disabled={!hasUnsavedChanges}
                onClick={onSaveSong}
              >
                {hasUnsavedChanges ? 'Save *' : 'Saved'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setSelectedAuditionTarget(null)
                  setClearSelectionTick((n) => n + 1)
                  onDeleteSong()
                }}
              >
                Delete
              </Button>
            </>
          )}

          <Input
            type="text"
            size="sm"
            className="studio-title-input"
            disabled={readOnly}
            value={project.title}
            onChange={(e) => safeChangeProject({ ...project, title: e.target.value })}
          />
          <label className="studio-inline-label">
            BPM
            <Input
              type="number"
              size="sm"
              className="studio-bpm-input"
              disabled={readOnly}
              min={50}
              max={180}
              value={project.bpm}
              onChange={(e) =>
                safeChangeProject({
                  ...project,
                  bpm: Math.max(50, Math.min(180, Number(e.target.value) || 92)),
                })
              }
            />
          </label>
          <label className="studio-inline-label">
            Key
            <Select
              size="sm"
              className="studio-key-tonic-select"
              aria-label="Key tonic"
              disabled={readOnly}
              value={project.key?.tonic ?? ''}
              onChange={(e) => {
                const value = e.target.value
                if (!value) {
                  safeChangeProject({ ...project, key: undefined })
                } else {
                  safeChangeProject({
                    ...project,
                    key: {
                      tonic: value as KeyTonic,
                      mode: project.key?.mode ?? 'major',
                    },
                  })
                }
              }}
            >
              <option value="">None</option>
              {KEY_TONICS.map((tonic) => (
                <option key={tonic} value={tonic}>
                  {tonic}
                </option>
              ))}
            </Select>
            {project.key && (
              <Select
                size="sm"
                className="studio-key-mode-select"
                aria-label="Key mode"
                disabled={readOnly}
                value={project.key.mode}
                onChange={(e) =>
                  safeChangeProject({
                    ...project,
                    key: {
                      tonic: project.key!.tonic,
                      mode: e.target.value as MusicalMode,
                    },
                  })
                }
              >
                {MUSICAL_MODES.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.label}
                  </option>
                ))}
              </Select>
            )}
          </label>
          <label className="studio-inline-label">
            Bars
            <Button
              size="xs"
              iconOnly
              disabled={readOnly}
              onClick={() =>
                safeChangeProject({
                  ...project,
                  totalMeasures: Math.max(4, project.totalMeasures - 2),
                })
              }
            >
              -
            </Button>
            <span>{project.totalMeasures}</span>
            <Button
              size="xs"
              iconOnly
              disabled={readOnly}
              onClick={() =>
                safeChangeProject({
                  ...project,
                  totalMeasures: Math.min(64, project.totalMeasures + 2),
                })
              }
            >
              +
            </Button>
          </label>
        </div>

        <div className="studio-toolbar-group">
          <Button
            size="sm"
            variant={auditioning ? 'active' : 'primary'}
            onClick={() => onToggleAudition(resolvedAuditionTarget)}
          >
            {auditioning
              ? '■ Pause (Space)'
              : resolvedAuditionTarget?.kind === 'phase'
                ? '▶ Loop Phase (Space)'
                : resolvedAuditionTarget?.kind === 'chord'
                  ? '▶ Loop Chord (Space)'
                  : resolvedAuditionTarget?.kind === 'clip'
                    ? '▶ Loop Clip (Space)'
                    : '▶ Play Song (Space)'}
          </Button>
          <Button size="sm" variant="success" onClick={onPlayAsLevel}>
            ▶ Play as Level
          </Button>
          <ToggleButton
            size="sm"
            active={isTabletLayout}
            title="Switch between touch-friendly Tablet layout and multi-pane Dock layout"
            onClick={toggleLayoutMode}
          >
            {isTabletLayout ? 'Tablet UI' : 'Dock UI'}
          </ToggleButton>
          {!isTabletLayout && (
            <Button
              size="sm"
              variant="ghost"
              title="Restore the default panel layout"
              onClick={() => {
                if (dockApiRef.current) {
                  applyDefaultStudioLayout(dockApiRef.current)
                }
              }}
            >
              Reset layout
            </Button>
          )}
        </div>
      </div>

      {/* Read-only banner for built-in repo songs */}
      {readOnly && (
        <div className="studio-readonly-banner">
          <span>
            <strong>Built-in Song (Read-only)</strong> — You can audition or play this level as-is, or make an editable copy to customize it.
          </span>
          <Button size="xs" variant="primary" onClick={onCopySong}>
            Make Editable Copy
          </Button>
        </div>
      )}

      {/* Workspace: responsive Tablet layout or desktop Dockview layout */}
      {isTabletLayout ? (
        <StudioTabletWorkspace
          activeTab={tabletTab}
          instrumentCount={project.instruments.length}
          armedClipName={armedClipName}
          hasSelectedClip={Boolean(selectedClip)}
          libraryOpen={tabletLibraryOpen}
          editorOpen={tabletEditorOpen}
          onChangeTab={setTabletTab}
          onOpenLibrary={() => setTabletLibraryOpen(true)}
          onCloseLibrary={() => setTabletLibraryOpen(false)}
          onToggleEditor={() => setTabletEditorOpen((v) => !v)}
          onCloseEditor={() => setTabletEditorOpen(false)}
          library={panels.library}
          arrangement={panels.arrangement}
          rack={panels.rack}
          editor={panels.editor}
          preview={panels.preview}
        />
      ) : (
        <StudioDock
          onReady={(api) => {
            dockApiRef.current = api
          }}
          titles={{ rack: `Rack (${project.instruments.length})` }}
          panels={panels}
        />
      )}
    </div>
  )
}
