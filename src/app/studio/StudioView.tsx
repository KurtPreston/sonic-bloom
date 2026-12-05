import type { DockviewApi } from 'dockview-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import {
  isRepoSong,
  type AuditionClipTarget,
  type SongClip,
  type SongProject,
  type StudioSongEntry,
} from '../../song'
import { ArrangementView } from './ArrangementView'
import { ClipEditor } from './ClipEditor'
import { ClipLibraryPanel } from './ClipLibraryPanel'
import { createCustomClip, type CustomClipKind } from './customClips'
import { RackView } from './RackView'
import { StudioDock, applyDefaultStudioLayout } from './StudioDock'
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
  readonly onToggleAudition: (target: AuditionClipTarget | null) => void
  readonly onSeekMeasure: (measure: number) => void
  readonly onPlayAsLevel: () => void
  // Rendered inside the Game Preview panel
  readonly previewPanel?: ReactNode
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
  const [armedClipId, setArmedClipId] = useState<string | null>(
    project.clips[0]?.id ?? null,
  )
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null)
  const [selectedClipTarget, setSelectedClipTarget] =
    useState<AuditionClipTarget | null>(null)
  const [clearSelectionTick, setClearSelectionTick] = useState(0)
  const dockApiRef = useRef<DockviewApi | null>(null)

  // Drop the selected clip and tell the arrangement to clear its highlight
  const clearSelection = useCallback(() => {
    setSelectedClipTarget(null)
    setClearSelectionTick((n) => n + 1)
  }, [])

  const readOnly = isRepoSong(project.id)
  const repoEntries = entries.filter((entry) => entry.readOnly)
  const userEntries = entries.filter((entry) => !entry.readOnly)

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
    selectedClipTarget,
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
    setSelectedClipTarget({ clipId: nextClip.id })
  }

  return (
    <div className="studio-shell">
      {/* Studio Song Library, Transport & View Toolbar */}
      <div className="studio-toolbar">
        <div className="studio-toolbar-group">
          <select
            className="studio-select studio-song-picker"
            aria-label="Select song"
            value={project.id}
            onChange={(e) => {
              setSelectedClipTarget(null)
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
          </select>

          <button type="button" className="btn btn-xs" onClick={onNewSong}>
            + New
          </button>
          <button type="button" className="btn btn-xs" onClick={onCopySong}>
            Copy
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                className="btn btn-xs"
                title="Undo (Cmd/Ctrl+Z)"
                disabled={!canUndo}
                onClick={onUndo}
              >
                ↶
              </button>
              <button
                type="button"
                className="btn btn-xs"
                title="Redo (Cmd/Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={onRedo}
              >
                ↷
              </button>
              <button
                type="button"
                className={`btn btn-xs ${hasUnsavedChanges ? 'btn-primary' : ''}`}
                disabled={!hasUnsavedChanges}
                onClick={onSaveSong}
              >
                {hasUnsavedChanges ? 'Save *' : 'Saved'}
              </button>
              <button
                type="button"
                className="btn btn-xs btn-danger"
                onClick={() => {
                  setSelectedClipTarget(null)
                  setClearSelectionTick((n) => n + 1)
                  onDeleteSong()
                }}
              >
                Delete
              </button>
            </>
          )}

          <input
            type="text"
            className="studio-input studio-title-input"
            disabled={readOnly}
            value={project.title}
            onChange={(e) => safeChangeProject({ ...project, title: e.target.value })}
          />
          <label className="studio-inline-label">
            BPM
            <input
              type="number"
              className="studio-input studio-bpm-input"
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
            Bars
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() =>
                safeChangeProject({
                  ...project,
                  totalMeasures: Math.max(4, project.totalMeasures - 2),
                })
              }
            >
              -
            </button>
            <span>{project.totalMeasures}</span>
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() =>
                safeChangeProject({
                  ...project,
                  totalMeasures: Math.min(64, project.totalMeasures + 2),
                })
              }
            >
              +
            </button>
          </label>
        </div>

        <div className="studio-toolbar-group">
          <button
            type="button"
            className={`btn ${auditioning ? 'btn-active' : 'btn-primary'}`}
            onClick={() => onToggleAudition(selectedClipTarget)}
          >
            {auditioning
              ? '■ Pause (Space)'
              : selectedClipTarget
                ? '▶ Loop Clip (Space)'
                : '▶ Play Song (Space)'}
          </button>
          <button
            type="button"
            className="btn btn-play-level"
            onClick={onPlayAsLevel}
          >
            ▶ Play as Level
          </button>
          <button
            type="button"
            className="btn"
            title="Restore the default panel layout"
            onClick={() => {
              if (dockApiRef.current) {
                applyDefaultStudioLayout(dockApiRef.current)
              }
            }}
          >
            Reset layout
          </button>
        </div>
      </div>

      {/* Read-only banner for built-in repo songs */}
      {readOnly && (
        <div className="studio-readonly-banner">
          <span>
            <strong>Built-in Song (Read-only)</strong> — You can audition or play this level as-is, or make an editable copy to customize it.
          </span>
          <button type="button" className="btn btn-xs btn-primary" onClick={onCopySong}>
            Make Editable Copy
          </button>
        </div>
      )}

      {/* Dockable workspace: library, arrangement, rack, editor, and game preview */}
      <StudioDock
        onReady={(api) => {
          dockApiRef.current = api
        }}
        titles={{ rack: `Rack (${project.instruments.length})` }}
        panels={{
          library: (
            <ClipLibraryPanel
              project={project}
              readOnly={readOnly}
              armedClipId={armedClipId}
              onArmClip={(clipId) => {
                setArmedClipId(clipId)
                setSelectedClipTarget({ clipId })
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
              onSelectClipTarget={(target) => setSelectedClipTarget(target)}
              onSeekMeasure={onSeekMeasure}
              onChangeProject={safeChangeProject}
            />
          ),
          rack: <RackView project={project} readOnly={readOnly} onChangeProject={safeChangeProject} />,
          editor: selectedClip ? (
            <ClipEditor
              clip={selectedClip}
              readOnly={readOnly}
              progress={clipProgress}
              onUpdateClip={updateClip}
              onClose={clearSelection}
            />
          ) : (
            <div className="studio-dock-empty">Select a clip in the arrangement or library to edit it.</div>
          ),
          preview: previewPanel ?? <div className="studio-dock-empty">Game preview</div>,
        }}
      />
    </div>
  )
}
