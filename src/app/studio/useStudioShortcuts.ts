import { useEffect } from 'react'
import type { AuditionClipTarget, SongProject } from '../../song'

interface StudioShortcutParams {
  readonly project: SongProject
  readonly readOnly: boolean
  readonly selectedClipTarget: AuditionClipTarget | null
  readonly onChangeProject: (next: SongProject) => void
  readonly onUndo: () => void
  readonly onRedo: () => void
  readonly onToggleAudition: (target: AuditionClipTarget | null) => void
  readonly clearSelection: () => void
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

export function useStudioShortcuts({
  project,
  readOnly,
  selectedClipTarget,
  onChangeProject,
  onUndo,
  onRedo,
  onToggleAudition,
  clearSelection,
}: StudioShortcutParams): void {
  // Keyboard shortcuts: Space play/pause, Esc clear selection, Delete/Backspace remove clip, Cmd/Ctrl+Z undo/redo
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearSelection()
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
        clearSelection()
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
  }, [clearSelection, onChangeProject, onRedo, onToggleAudition, onUndo, project, readOnly, selectedClipTarget])
}
