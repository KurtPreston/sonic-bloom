import { useState } from 'react'
import {
  createBlankUserSong,
  deleteUserSong,
  duplicateSongAsUserCopy,
  isRepoSong,
  listStudioSongEntries,
  loadActiveStudioSongId,
  loadUserSongs,
  saveActiveStudioSongId,
  saveUserSong,
  type AuditionClipTarget,
  type SongProject,
} from '../../song'
import type { JamRuntime } from '../jamRuntime'

// Studio song library, undo/redo history, and audition playhead state
export function useStudioSong({
  runtime,
  handleUnlockAudio,
}: {
  readonly runtime: JamRuntime
  readonly handleUnlockAudio: () => Promise<void>
}) {
  const [userSongs, setUserSongs] = useState<SongProject[]>(() => loadUserSongs())
  const [studioProject, setStudioProject] = useState<SongProject>(() => {
    const entries = listStudioSongEntries(loadUserSongs())
    const activeId = loadActiveStudioSongId()
    const found =
      entries.find((entry) => entry.project.id === activeId)?.project ??
      entries[0].project
    runtime.songPlayback.setProject(found)
    return found
  })
  const [studioUnsaved, setStudioUnsaved] = useState(false)
  const [studioUndoStack, setStudioUndoStack] = useState<SongProject[]>([])
  const [studioRedoStack, setStudioRedoStack] = useState<SongProject[]>([])
  const [studioAuditioning, setStudioAuditioning] = useState(false)
  const [studioPlayheadMeasure, setStudioPlayheadMeasure] = useState<number | null>(
    null,
  )

  const studioEntries = listStudioSongEntries(userSongs)

  const resetStudioHistory = () => {
    setStudioUndoStack([])
    setStudioRedoStack([])
  }

  const selectStudioSong = (songId: string) => {
    const entry = studioEntries.find((item) => item.project.id === songId)
    if (!entry) {
      return
    }
    runtime.songPlayback.stopAudition()
    setStudioAuditioning(false)
    setStudioPlayheadMeasure(null)
    setStudioProject(entry.project)
    runtime.songPlayback.setProject(entry.project)
    saveActiveStudioSongId(entry.project.id)
    setStudioUnsaved(false)
    resetStudioHistory()
  }

  const handleStudioProjectChange = (next: SongProject) => {
    if (isRepoSong(next.id)) {
      return
    }
    setStudioUndoStack((prev) => [...prev.slice(-49), studioProject])
    setStudioRedoStack([])
    setStudioProject(next)
    runtime.songPlayback.setProject(next)
    setStudioUnsaved(true)
  }

  const handleUndoStudio = () => {
    if (isRepoSong(studioProject.id) || studioUndoStack.length === 0) {
      return
    }
    const previous = studioUndoStack[studioUndoStack.length - 1]
    setStudioUndoStack((prev) => prev.slice(0, -1))
    setStudioRedoStack((prev) => [...prev, studioProject])
    setStudioProject(previous)
    runtime.songPlayback.setProject(previous)
    setStudioUnsaved(true)
  }

  const handleRedoStudio = () => {
    if (isRepoSong(studioProject.id) || studioRedoStack.length === 0) {
      return
    }
    const next = studioRedoStack[studioRedoStack.length - 1]
    setStudioRedoStack((prev) => prev.slice(0, -1))
    setStudioUndoStack((prev) => [...prev.slice(-49), studioProject])
    setStudioProject(next)
    runtime.songPlayback.setProject(next)
    setStudioUnsaved(true)
  }

  const handleSaveStudioSong = () => {
    if (isRepoSong(studioProject.id)) {
      return
    }
    const nextUserSongs = saveUserSong(studioProject)
    setUserSongs(nextUserSongs)
    saveActiveStudioSongId(studioProject.id)
    setStudioUnsaved(false)
  }

  const handleNewStudioSong = () => {
    const created = createBlankUserSong(userSongs.length + 1)
    const nextUserSongs = saveUserSong(created)
    setUserSongs(nextUserSongs)
    runtime.songPlayback.stopAudition()
    setStudioAuditioning(false)
    setStudioPlayheadMeasure(null)
    setStudioProject(created)
    runtime.songPlayback.setProject(created)
    saveActiveStudioSongId(created.id)
    setStudioUnsaved(false)
    resetStudioHistory()
  }

  const handleCopyStudioSong = () => {
    const copy = duplicateSongAsUserCopy(studioProject)
    const nextUserSongs = saveUserSong(copy)
    setUserSongs(nextUserSongs)
    runtime.songPlayback.stopAudition()
    setStudioAuditioning(false)
    setStudioPlayheadMeasure(null)
    setStudioProject(copy)
    runtime.songPlayback.setProject(copy)
    saveActiveStudioSongId(copy.id)
    setStudioUnsaved(false)
    resetStudioHistory()
  }

  const handleDeleteStudioSong = () => {
    if (isRepoSong(studioProject.id)) {
      return
    }
    const nextUserSongs = deleteUserSong(studioProject.id)
    setUserSongs(nextUserSongs)
    const nextEntries = listStudioSongEntries(nextUserSongs)
    const fallback = nextEntries[0].project
    runtime.songPlayback.stopAudition()
    setStudioAuditioning(false)
    setStudioPlayheadMeasure(null)
    setStudioProject(fallback)
    runtime.songPlayback.setProject(fallback)
    saveActiveStudioSongId(fallback.id)
    setStudioUnsaved(false)
    resetStudioHistory()
  }

  const handleToggleStudioAudition = (target: AuditionClipTarget | null) => {
    if (runtime.songPlayback.isAuditioning()) {
      runtime.songPlayback.stopAudition()
      setStudioAuditioning(false)
      return
    }
    const startMeasure = target ? (target.startMeasure ?? 0) : (studioPlayheadMeasure ?? 0)
    void handleUnlockAudio().then(() => {
      runtime.songPlayback.setProject(studioProject)
      runtime.songPlayback.startAudition(target, startMeasure)
      setStudioAuditioning(true)
      setStudioPlayheadMeasure(startMeasure)
    })
  }

  const handleSeekStudioMeasure = (measure: number) => {
    const clamped = Math.max(0, Math.min(studioProject.totalMeasures - 1, measure))
    setStudioPlayheadMeasure(clamped)
    if (runtime.songPlayback.isAuditioning()) {
      runtime.songPlayback.seekAudition(clamped)
    }
  }

  return {
    studioProject,
    studioEntries,
    studioUnsaved,
    studioUndoStack,
    studioRedoStack,
    studioAuditioning,
    studioPlayheadMeasure,
    setStudioAuditioning,
    setStudioPlayheadMeasure,
    selectStudioSong,
    handleStudioProjectChange,
    handleUndoStudio,
    handleRedoStudio,
    handleSaveStudioSong,
    handleNewStudioSong,
    handleCopyStudioSong,
    handleDeleteStudioSong,
    handleToggleStudioAudition,
    handleSeekStudioMeasure,
  }
}
