import { useEffect, useState } from 'react'
import {
  isRepoSong,
  type AuditionClipTarget,
  type SongClip,
  type SongProject,
  type StudioSongEntry,
} from '../../song'
import { ArrangementView } from './ArrangementView'
import { ClipEditor } from './ClipEditor'
import { RackView } from './RackView'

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
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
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
}: StudioViewProps) {
  const [subView, setSubView] = useState<'arrangement' | 'rack'>('arrangement')
  const [armedClipId, setArmedClipId] = useState<string | null>(
    project.clips[0]?.id ?? null,
  )
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null)
  const [selectedClipTarget, setSelectedClipTarget] =
    useState<AuditionClipTarget | null>(null)
  const [clearSelectionTick, setClearSelectionTick] = useState(0)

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

  // Keyboard shortcuts: Space play/pause, Esc clear selection, Delete/Backspace remove clip, Cmd/Ctrl+Z undo/redo
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedClipTarget(null)
        setClearSelectionTick((n) => n + 1)
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
        return
      }
      if (isEditableElement(event.target)) {
        return
      }

      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (!readOnly) {
          if (event.shiftKey) {
            onRedo()
          } else {
            onUndo()
          }
        }
        return
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        if (!readOnly) {
          onRedo()
        }
        return
      } else if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !readOnly &&
        selectedClipTarget
      ) {
        event.preventDefault()
        if (selectedClipTarget.placementId && selectedClipTarget.instrumentId) {
          onChangeProject({
            ...project,
            tracks: project.tracks.map((track) =>
              track.instrumentId !== selectedClipTarget.instrumentId
                ? track
                : {
                    ...track,
                    sequencerClips: track.sequencerClips.filter(
                      (p) => p.id !== selectedClipTarget.placementId,
                    ),
                    controllerClips: track.controllerClips.filter(
                      (p) => p.id !== selectedClipTarget.placementId,
                    ),
                  },
            ),
          })
        } else {
          onChangeProject({
            ...project,
            clips: project.clips.filter((c) => c.id !== selectedClipTarget.clipId),
            tracks: project.tracks.map((track) => ({
              ...track,
              sequencerClips: track.sequencerClips.filter(
                (p) => p.clipId !== selectedClipTarget.clipId,
              ),
              controllerClips: track.controllerClips.filter(
                (p) => p.clipId !== selectedClipTarget.clipId,
              ),
            })),
          })
        }
        setSelectedClipTarget(null)
        setClearSelectionTick((n) => n + 1)
        return
      } else if (event.code === 'Space' && !event.repeat) {
        event.preventDefault()
        onToggleAudition(selectedClipTarget)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onChangeProject, onRedo, onToggleAudition, onUndo, project, readOnly, selectedClipTarget])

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

  const createCustomClip = (kind: 'drum-grid' | 'arpeggiator' | 'piano-roll' | 'controller') => {
    if (readOnly) {
      return
    }
    const id = `custom-${kind}-${Date.now().toString(36)}`
    let nextClip: SongClip
    if (kind === 'drum-grid') {
      nextClip = {
        id,
        name: 'Custom Beat',
        kind: 'drum-grid',
        lengthMeasures: 1,
        color: '#ff5a3c',
        notes: [
          { id: `${id}-1`, beat: 0, voice: 'kick', velocity: 0.9, accent: true },
          { id: `${id}-2`, beat: 1, voice: 'snare', velocity: 0.85, accent: true },
          { id: `${id}-3`, beat: 2, voice: 'kick', velocity: 0.88 },
          { id: `${id}-4`, beat: 3, voice: 'snare', velocity: 0.85, accent: true },
        ],
      }
    } else if (kind === 'arpeggiator') {
      nextClip = {
        id,
        name: 'Custom Arp',
        kind: 'arpeggiator',
        lengthMeasures: 1,
        color: '#22d3ee',
        notes: [
          { id: `${id}-1`, beat: 0, durationBeats: 0.45, degree: 0, octaveOffset: 0, velocity: 0.8 },
          { id: `${id}-2`, beat: 1, durationBeats: 0.45, degree: 1, octaveOffset: 0, velocity: 0.75 },
          { id: `${id}-3`, beat: 2, durationBeats: 0.45, degree: 2, octaveOffset: 0, velocity: 0.8 },
          { id: `${id}-4`, beat: 3, durationBeats: 0.45, degree: 1, octaveOffset: 0, velocity: 0.75 },
        ],
      }
    } else if (kind === 'piano-roll') {
      nextClip = {
        id,
        name: 'Custom Piano Roll',
        kind: 'piano-roll',
        lengthMeasures: 1,
        color: '#34d399',
        notes: [
          { id: `${id}-1`, beat: 0, durationBeats: 0.9, midiNote: 60, velocity: 0.8 },
          { id: `${id}-2`, beat: 2, durationBeats: 0.9, midiNote: 64, velocity: 0.8 },
        ],
      }
    } else {
      nextClip = {
        id,
        name: 'Custom Sweep',
        kind: 'controller',
        lengthMeasures: 1,
        color: '#facc15',
        rampBeats: 4,
        override: { filter: { cutoffHz: 4800 } },
      }
    }

    safeChangeProject({ ...project, clips: [...project.clips, nextClip] })
    setArmedClipId(nextClip.id)
    setSelectedClipTarget({ clipId: nextClip.id })
  }

  const drumClips = project.clips.filter((c) => c.kind === 'drum-grid')
  const melodicClips = project.clips.filter(
    (c) => c.kind === 'arpeggiator' || c.kind === 'piano-roll',
  )
  const controllerClips = project.clips.filter((c) => c.kind === 'controller')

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

      {/* Main Workspace: Clip Browser + Arrangement / Rack */}
      <div className="studio-body">
        <aside className="studio-browser">
          <div className="studio-browser-head">
            <strong>Clip Library</strong>
            <span className="studio-muted">
              {readOnly ? 'Read-only' : 'Drag or double-click lane'}
            </span>
          </div>

          <div className="studio-browser-new">
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() => createCustomClip('drum-grid')}
            >
              + Drum
            </button>
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() => createCustomClip('arpeggiator')}
            >
              + Arp
            </button>
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() => createCustomClip('piano-roll')}
            >
              + Piano
            </button>
            <button
              type="button"
              className="btn btn-xs"
              disabled={readOnly}
              onClick={() => createCustomClip('controller')}
            >
              + Ctrl
            </button>
          </div>

          <div className="studio-browser-section">
            <h4>Drum Grid</h4>
            {drumClips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                draggable={!readOnly}
                className={`studio-browser-clip ${armedClipId === clip.id ? 'armed' : ''}`}
                style={{ borderLeftColor: clip.color }}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', clip.id)
                  e.dataTransfer.effectAllowed = 'copy'
                  setDraggingClipId(clip.id)
                }}
                onDragEnd={() => setDraggingClipId(null)}
                onClick={() => {
                  setArmedClipId(clip.id)
                  setSelectedClipTarget({ clipId: clip.id })
                }}
              >
                <span>{clip.name}</span>
                <span className="studio-muted">{clip.lengthMeasures}m</span>
              </button>
            ))}
          </div>

          <div className="studio-browser-section">
            <h4>Arp &amp; Piano</h4>
            {melodicClips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                draggable={!readOnly}
                className={`studio-browser-clip ${armedClipId === clip.id ? 'armed' : ''}`}
                style={{ borderLeftColor: clip.color }}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', clip.id)
                  e.dataTransfer.effectAllowed = 'copy'
                  setDraggingClipId(clip.id)
                }}
                onDragEnd={() => setDraggingClipId(null)}
                onClick={() => {
                  setArmedClipId(clip.id)
                  setSelectedClipTarget({ clipId: clip.id })
                }}
              >
                <span>{clip.name}</span>
                <span className="studio-muted">{clip.lengthMeasures}m</span>
              </button>
            ))}
          </div>

          <div className="studio-browser-section">
            <h4>Controller</h4>
            {controllerClips.map((clip) => (
              <button
                key={clip.id}
                type="button"
                draggable={!readOnly}
                className={`studio-browser-clip ${armedClipId === clip.id ? 'armed' : ''}`}
                style={{ borderLeftColor: clip.color }}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', clip.id)
                  e.dataTransfer.effectAllowed = 'copy'
                  setDraggingClipId(clip.id)
                }}
                onDragEnd={() => setDraggingClipId(null)}
                onClick={() => {
                  setArmedClipId(clip.id)
                  setSelectedClipTarget({ clipId: clip.id })
                }}
              >
                <span>{clip.name}</span>
                <span className="studio-muted">{clip.lengthMeasures}m</span>
              </button>
            ))}
          </div>
        </aside>

        <main className="studio-main">
          <div className="studio-subview-tabs" role="tablist" aria-label="Studio views">
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'arrangement'}
              className={`studio-tab ${subView === 'arrangement' ? 'active' : ''}`}
              onClick={() => setSubView('arrangement')}
            >
              Arrangement
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'rack'}
              className={`studio-tab ${subView === 'rack' ? 'active' : ''}`}
              onClick={() => setSubView('rack')}
            >
              Rack ({project.instruments.length})
            </button>
          </div>
          {subView === 'arrangement' ? (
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
          ) : (
            <RackView
              project={project}
              readOnly={readOnly}
              onChangeProject={safeChangeProject}
            />
          )}
        </main>
      </div>

      {/* Bottom Contextual Clip Editor */}
      {selectedClip && (
        <ClipEditor
          clip={selectedClip}
          readOnly={readOnly}
          progress={clipProgress}
          onUpdateClip={updateClip}
          onClose={() => {
            setSelectedClipTarget(null)
            setClearSelectionTick((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
