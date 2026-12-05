import { useEffect, useRef, useState } from 'react'
import {
  hitTestSpatialKit,
  renderBossArena,
  renderSpatialKitCues,
  renderTraversalWorld,
  type ExperienceMode,
  type GameSessionSnapshot,
} from '../game'
import { formatMidiNote, type MidiAdapterState } from '../input'
import {
  type ClockSnapshot,
  type PerformanceEvent,
} from '../music-core'
import { renderStage } from '../visual'
import { renderAvSynthStage, type AvSynthPatch } from '../synth'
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
} from '../song'
import { PlaytestTelemetryStore } from '../telemetry/playtestTelemetry'
import { ControlDrawer } from './ControlDrawer'
import { GameHud } from './GameHud'
import { JamRuntime } from './jamRuntime'
import { LevelCompleteModal } from './LevelCompleteModal'
import { formatRoutePath, formatRouteTitle, parseRoute, type AppRoute } from './routes'
import { StudioView } from './studio/StudioView'
import { SynthLabPanel } from './SynthLabPanel'
import { TelemetryDrawer } from './TelemetryDrawer'

// One-octave C4-C5 on-screen piano keys for quick playtesting without hardware
const ONSCREEN_PIANO_KEYS = [
  { note: 60, label: 'C4', sharp: false },
  { note: 61, label: 'C#', sharp: true },
  { note: 62, label: 'D4', sharp: false },
  { note: 63, label: 'D#', sharp: true },
  { note: 64, label: 'E4', sharp: false },
  { note: 65, label: 'F4', sharp: false },
  { note: 66, label: 'F#', sharp: true },
  { note: 67, label: 'G4', sharp: false },
  { note: 68, label: 'G#', sharp: true },
  { note: 69, label: 'A4', sharp: false },
  { note: 70, label: 'A#', sharp: true },
  { note: 71, label: 'B4', sharp: false },
  { note: 72, label: 'C5', sharp: false },
] as const

// Main Wave 1 Jam Sandbox integrating Canvas 2D visuals, Web Audio, Web MIDI, and diagnostics
export function JamSandbox() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const kitCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const [runtime] = useState(() => {
    const rt = new JamRuntime()
    const initialRoute = parseRoute(window.location.pathname)
    if (initialRoute.mode === 'traversal' && initialRoute.songId) {
      rt.game.setTraversalSong(initialRoute.songId)
    }
    rt.game.setMode(initialRoute.mode)
    return rt
  })

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [telemetryOpen, setTelemetryOpen] = useState(false)
  const [telemetryStore] = useState(() => new PlaytestTelemetryStore())
  const [levelCompleteOpen, setLevelCompleteOpen] = useState(false)
  const [dockMode, setDockMode] = useState<'drums' | 'piano'>(() =>
    runtime.game.getMode() === 'synth' ? 'piano' : 'drums',
  )
  const [avSynthPatch, setAvSynthPatch] = useState<AvSynthPatch>(() =>
    runtime.avSynth.getPatch(),
  )
  const [avSynthBpm, setAvSynthBpm] = useState<number>(() =>
    runtime.avSynth.getBpm(),
  )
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
  const [audioState, setAudioState] = useState<AudioContextState | 'uninitialized'>(
    runtime.clock.getState(),
  )
  const [drumsMuted, setDrumsMuted] = useState(false)
  const [pianoMuted, setPianoMuted] = useState(false)
  const [midiState, setMidiState] = useState<MidiAdapterState>(
    runtime.midi.getState(),
  )
  const [clockSnapshot, setClockSnapshot] = useState<ClockSnapshot>(
    runtime.clock.now(),
  )
  const [gameSnapshot, setGameSnapshot] = useState<GameSessionSnapshot>(
    runtime.game.getSnapshot(),
  )
  const [lastEvent, setLastEvent] = useState<PerformanceEvent | null>(null)
  const [hitCount, setHitCount] = useState(0)

  // Keyboard shortcuts: Escape toggles pause/closes overlays; Enter starts or resumes a run
  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      if (event.repeat) {
        return
      }
      if (event.key === 'Escape') {
        if (drawerOpen) {
          setDrawerOpen(false)
        } else if (telemetryOpen) {
          setTelemetryOpen(false)
        } else if (levelCompleteOpen) {
          setLevelCompleteOpen(false)
        } else if (runtime.game.getMode() !== 'jam') {
          if (runtime.game.transport.isRunning()) {
            runtime.game.pause()
            setGameSnapshot(runtime.game.getSnapshot())
          } else if (runtime.game.transport.isPaused()) {
            void runtime.unlockAudio().then(() => {
              setAudioState(runtime.clock.getState())
              setClockSnapshot(runtime.clock.now())
              runtime.game.resume()
              setGameSnapshot(runtime.game.getSnapshot())
            })
          }
        }
      } else if (event.key === 'Enter') {
        if (drawerOpen || telemetryOpen || levelCompleteOpen) {
          return
        }
        const target = event.target as HTMLElement | null
        const tag = target?.tagName
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') {
          return
        }
        if (
          runtime.game.getMode() === 'jam' ||
          runtime.game.getMode() === 'synth' ||
          runtime.game.getMode() === 'studio'
        ) {
          return
        }
        if (runtime.game.transport.isPaused()) {
          event.preventDefault()
          void runtime.unlockAudio().then(() => {
            setAudioState(runtime.clock.getState())
            setClockSnapshot(runtime.clock.now())
            runtime.game.resume()
            setGameSnapshot(runtime.game.getSnapshot())
          })
        } else if (!runtime.game.transport.isRunning()) {
          event.preventDefault()
          void runtime.unlockAudio().then(() => {
            setAudioState(runtime.clock.getState())
            setClockSnapshot(runtime.clock.now())
            runtime.game.restart()
            setGameSnapshot(runtime.game.getSnapshot())
          })
        }
      }
    }
    window.addEventListener('keydown', handleShortcuts)
    return () => {
      window.removeEventListener('keydown', handleShortcuts)
    }
  }, [drawerOpen, telemetryOpen, levelCompleteOpen, runtime])

  // Open the Level Complete score card shortly after finishing (letting Claus's explosion play first)
  useEffect(() => {
    if (!gameSnapshot.progress.songCompleted || gameSnapshot.mode !== 'traversal') {
      setLevelCompleteOpen(false)
      return
    }
    const delayMs = runtime.game.bossDefeatedAgeSec !== null ? 2100 : 600
    const timer = window.setTimeout(() => {
      setLevelCompleteOpen(true)
    }, delayMs)
    return () => {
      window.clearTimeout(timer)
    }
  }, [gameSnapshot.progress.songCompleted, gameSnapshot.mode, runtime])

  // Sync URL on mount and respond to browser Back/Forward navigation
  useEffect(() => {
    const applyRouteFromLocation = (replaceCanonical: boolean) => {
      const route = parseRoute(window.location.pathname)
      if (route.mode === 'traversal' && route.songId) {
        runtime.game.setTraversalSong(route.songId)
      }
      runtime.game.setMode(route.mode)
      runtime.syncInputMode(route.mode)
      if (route.mode === 'synth') {
        setDockMode('piano')
      }
      const canonical = formatRoutePath(route)
      if (replaceCanonical && window.location.pathname !== canonical) {
        window.history.replaceState(null, '', canonical)
      }
      document.title = formatRouteTitle(route)
      setGameSnapshot(runtime.game.getSnapshot())
    }

    applyRouteFromLocation(true)
    const handlePopState = () => {
      applyRouteFromLocation(false)
    }
    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [runtime])

  const syncGameSnapshot = () => {
    setGameSnapshot(runtime.game.getSnapshot())
  }

  const pushRoute = (route: AppRoute) => {
    const path = formatRoutePath(route)
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path)
    }
    document.title = formatRouteTitle(route)
  }

  const handleModeChange = (mode: ExperienceMode) => {
    runtime.game.setMode(mode)
    runtime.syncInputMode(mode)
    if (mode !== 'studio') {
      setStudioAuditioning(false)
      setStudioPlayheadMeasure(null)
    }
    if (mode === 'synth') {
      setDockMode('piano')
    }
    const snapshot = runtime.game.getSnapshot()
    pushRoute({
      mode,
      songId: mode === 'traversal' ? snapshot.songId : undefined,
    })
    setGameSnapshot(snapshot)
  }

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

  const handlePlayStudioAsLevel = () => {
    setStudioAuditioning(false)
    setStudioPlayheadMeasure(null)
    runtime.loadStudioProjectIntoTraversal(studioProject)
    const snapshot = runtime.game.getSnapshot()
    document.title = `Sonic Bloom — ${studioProject.title}`
    setGameSnapshot(snapshot)
    void handleUnlockAudio().then(() => {
      runtime.game.restart()
      syncGameSnapshot()
    })
  }

  const handleSongChange = (songId: string) => {
    runtime.game.setTraversalSong(songId)
    pushRoute({ mode: 'traversal', songId })
    syncGameSnapshot()
  }

  const handleUnlockAudio = async () => {
    await runtime.unlockAudio()
    setAudioState(runtime.clock.getState())
    setClockSnapshot(runtime.clock.now())
  }

  // Wire keyboard adapter, MIDI state updates, diagnostics, and 60fps Canvas loop
  useEffect(() => {
    runtime.start()

    const unsubMidi = runtime.midi.subscribe((nextState) => {
      setMidiState(nextState)
      runtime.game.setHiHatPedalDown((nextState.hiHatPedalCc4 ?? 0) >= 64)
    })

    const unsubBus = runtime.bus.subscribe((event) => {
      if (event.kind === 'note-on') {
        setLastEvent(event)
        setHitCount((count) => count + 1)
      }
    })

    // Unlock audio automatically on the first key or pointer interaction
    const unlockOnGesture = () => {
      if (runtime.clock.getState() !== 'running') {
        void runtime.unlockAudio().then(() => {
          setAudioState(runtime.clock.getState())
          setClockSnapshot(runtime.clock.now())
        })
      }
    }
    window.addEventListener('keydown', unlockOnGesture, { passive: true })
    window.addEventListener('pointerdown', unlockOnGesture, { passive: true })

    runtime.game.setTelemetryListener((record) => {
      telemetryStore.recordAttempt(record)
    })

    let rafId = 0
    let lastFrameMs = performance.now()
    let hudSyncAccumulator = 0
    let loopActive = true
    const scopeBuffer = new Float32Array(256)

    const renderLoop = (nowMs: number) => {
      if (!loopActive) {
        return
      }
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000)
      lastFrameMs = nowMs

      const activeMode = runtime.game.getMode()
      runtime.stage.step(dtSec)
      runtime.game.step(dtSec)
      if (activeMode === 'synth') {
        runtime.avSynthVisual.step({
          dtSec,
          patch: runtime.avSynth.getPatch(),
        })
      } else if (activeMode === 'studio' && runtime.songPlayback.isAuditioning()) {
        const audition = runtime.songPlayback.stepAudition()
        hudSyncAccumulator += dtSec
        if (hudSyncAccumulator >= 0.06) {
          hudSyncAccumulator = 0
          setStudioPlayheadMeasure(audition.currentMeasure)
        }
      }

      // Sync React HUD state ~12 times/sec during active gameplay to avoid 60fps React re-renders
      hudSyncAccumulator += dtSec
      if (
        hudSyncAccumulator >= 0.08 &&
        activeMode !== 'jam' &&
        activeMode !== 'synth' &&
        activeMode !== 'studio'
      ) {
        hudSyncAccumulator = 0
        setGameSnapshot(runtime.game.getSnapshot())
      }

      const canvas = canvasRef.current
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const rect = canvas.getBoundingClientRect()
        const targetW = Math.max(1, Math.round(rect.width * dpr))
        const targetH = Math.max(1, Math.round(rect.height * dpr))
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.save()
          ctx.scale(dpr, dpr)
          if (activeMode === 'jam') {
            renderStage({
              ctx,
              width: rect.width,
              height: rect.height,
              state: runtime.stage,
            })
          } else if (activeMode === 'synth') {
            const hasScope = runtime.avSynth.getWaveformSamples(scopeBuffer)
            renderAvSynthStage({
              ctx,
              width: rect.width,
              height: rect.height,
              state: runtime.avSynthVisual,
              patch: runtime.avSynth.getPatch(),
              timeSec: runtime.clock.now().audioTimeSec,
              bpm: runtime.avSynth.getBpm(),
              waveformSamples: hasScope ? scopeBuffer : undefined,
            })
          } else {
            const rawBeat = runtime.game.transport.getRawBeat(
              runtime.clock.now().audioTimeSec,
            )
            if (activeMode === 'traversal') {
              renderTraversalWorld({
                ctx,
                width: rect.width,
                height: rect.height,
                session: runtime.game,
                rawBeat,
              })
            } else {
              renderBossArena({
                ctx,
                width: rect.width,
                height: rect.height,
                session: runtime.game,
                rawBeat,
              })
            }
          }
          ctx.restore()
        }
      }

      // Render the spatial drum kit visualization in its dedicated bottom dock canvas
      const kitCanvas = kitCanvasRef.current
      if (kitCanvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const rect = kitCanvas.getBoundingClientRect()
        const targetW = Math.max(1, Math.round(rect.width * dpr))
        const targetH = Math.max(1, Math.round(rect.height * dpr))
        if (kitCanvas.width !== targetW || kitCanvas.height !== targetH) {
          kitCanvas.width = targetW
          kitCanvas.height = targetH
        }
        const kitCtx = kitCanvas.getContext('2d')
        if (kitCtx) {
          kitCtx.save()
          kitCtx.scale(dpr, dpr)
          const rawBeat = runtime.game.transport.getRawBeat(
            runtime.clock.now().audioTimeSec,
          )
          renderSpatialKitCues({
            ctx: kitCtx,
            width: rect.width,
            height: rect.height,
            session: runtime.game,
            rawBeat,
            showCues: runtime.game.getShowSpatialCues(),
          })
          kitCtx.restore()
        }
      }

      rafId = window.requestAnimationFrame(renderLoop)
    }

    const startRenderLoop = () => {
      if (loopActive && rafId !== 0) {
        return
      }
      loopActive = true
      lastFrameMs = performance.now()
      rafId = window.requestAnimationFrame(renderLoop)
    }

    // Idle the animation loop and auto-pause active runs whenever the window loses focus
    const handleUnfocus = () => {
      loopActive = false
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      runtime.piano.releaseAll()
      runtime.avSynth.releaseAll()
      runtime.avSynthVisual.releaseAll(runtime.avSynth.getPatch())
      if (runtime.game.transport.isRunning()) {
        runtime.game.pause()
        setGameSnapshot(runtime.game.getSnapshot())
      }
    }

    const handleFocus = () => {
      if (!document.hidden) {
        startRenderLoop()
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleUnfocus()
      } else {
        handleFocus()
      }
    }

    window.addEventListener('blur', handleUnfocus)
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    if (!document.hidden && document.hasFocus()) {
      startRenderLoop()
    } else {
      loopActive = false
    }

    return () => {
      loopActive = false
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('blur', handleUnfocus)
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('keydown', unlockOnGesture)
      window.removeEventListener('pointerdown', unlockOnGesture)
      unsubMidi()
      unsubBus()
      runtime.stop()
    }
  }, [runtime])

  const midiBadge =
    midiState.status === 'ready'
      ? `MIDI: ${midiState.devices.length} connected`
      : midiState.status === 'requesting'
        ? 'MIDI: Connecting...'
        : midiState.status === 'denied'
          ? 'MIDI: Denied'
          : midiState.status === 'error'
            ? 'MIDI: Error'
            : midiState.status === 'unsupported'
              ? 'MIDI: Unavailable'
              : 'MIDI: Connect'

  const dispatchDeltaMs = lastEvent
    ? Math.max(0, lastEvent.receivedAtMs - lastEvent.realTimeMs).toFixed(1)
    : null

  return (
    <div className="sandbox-shell">
      {/* Row 1: App bar (mode switcher, audio/MIDI status, drawers) */}
      <header className="top-bar">
        <div className="brand">
          <span className="brand-title">Sonic Bloom</span>
          <div className="mode-switcher" role="tablist" aria-label="Experience mode">
            {(
              [
                ['jam', 'Jam'],
                ['synth', 'Synth Lab'],
                ['studio', 'Studio'],
                ['traversal', 'Traversal'],
                ['boss', 'Boss Echo'],
              ] as const
            ).map(([modeId, label]) => (
              <button
                key={modeId}
                type="button"
                role="tab"
                aria-selected={gameSnapshot.mode === modeId}
                className={
                  gameSnapshot.mode === modeId ? 'pill pill-ok' : 'pill'
                }
                onClick={() => {
                  handleModeChange(modeId)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={audioState === 'running' ? 'pill pill-ok' : 'pill pill-warn'}
            onClick={() => {
              void handleUnlockAudio()
            }}
          >
            {audioState === 'running'
              ? drumsMuted && pianoMuted
                ? 'Audio: Muted'
                : 'Audio: Live'
              : 'Click to Enable Audio'}
          </button>

          <button
            type="button"
            className={
              midiState.status === 'ready' && midiState.devices.length > 0
                ? 'pill pill-ok'
                : 'pill'
            }
            onClick={() => {
              if (
                midiState.status === 'idle' ||
                midiState.status === 'error'
              ) {
                void runtime.midi.connect()
              } else {
                setDrawerOpen(true)
              }
            }}
          >
            {midiBadge}
          </button>

          <button
            type="button"
            className="pill"
            onClick={() => {
              setTelemetryOpen((open) => !open)
            }}
          >
            Telemetry
          </button>

          <button
            type="button"
            className="pill"
            onClick={() => {
              setClockSnapshot(runtime.clock.now())
              setDrawerOpen((open) => !open)
            }}
          >
            Setup &amp; Calibration
          </button>
        </div>
      </header>

      {/* Gameplay HUD for Traversal and Boss Echo */}
      <GameHud
        snapshot={gameSnapshot}
        onPlayOrRestart={() => {
          void handleUnlockAudio().then(() => {
            runtime.game.restart()
            syncGameSnapshot()
          })
        }}
        onPause={() => {
          runtime.game.pause()
          syncGameSnapshot()
        }}
        onResume={() => {
          void handleUnlockAudio().then(() => {
            runtime.game.resume()
            syncGameSnapshot()
          })
        }}
        onStop={() => {
          runtime.game.stop()
          syncGameSnapshot()
        }}
        onBpmChange={(bpm) => {
          runtime.game.setBpm(bpm)
          syncGameSnapshot()
        }}
        onSelectSection={(sectionIndex) => {
          void handleUnlockAudio().then(() => {
            runtime.game.jumpToSection(sectionIndex)
            syncGameSnapshot()
          })
        }}
        onSongChange={(songId) => {
          handleSongChange(songId)
        }}
        onTimingChange={(preset) => {
          runtime.game.setTimingPreset(preset)
          syncGameSnapshot()
        }}
        onPolicyChange={(policy) => {
          runtime.game.setPolicy(policy)
          syncGameSnapshot()
        }}
        onToggleCues={() => {
          runtime.game.setShowSpatialCues(!runtime.game.getShowSpatialCues())
          syncGameSnapshot()
        }}
        onToggleChords={() => {
          runtime.game.setChordsEnabled(!runtime.backing.isChordsEnabled())
          syncGameSnapshot()
        }}
        onToggleClick={() => {
          runtime.game.setClickEnabled(!runtime.backing.isClickEnabled())
          syncGameSnapshot()
        }}
      />

      {/* Main workspace: either full-height Song Studio DAW or Canvas 2D stage */}
      {gameSnapshot.mode === 'studio' ? (
        <div className="stage-viewport">
          <StudioView
            project={studioProject}
            entries={studioEntries}
            hasUnsavedChanges={studioUnsaved}
            canUndo={studioUndoStack.length > 0}
            canRedo={studioRedoStack.length > 0}
            auditioning={studioAuditioning}
            playheadMeasure={studioPlayheadMeasure}
            onSelectSong={selectStudioSong}
            onChangeProject={handleStudioProjectChange}
            onUndo={handleUndoStudio}
            onRedo={handleRedoStudio}
            onSaveSong={handleSaveStudioSong}
            onNewSong={handleNewStudioSong}
            onCopySong={handleCopyStudioSong}
            onDeleteSong={handleDeleteStudioSong}
            onToggleAudition={handleToggleStudioAudition}
            onSeekMeasure={handleSeekStudioMeasure}
            onPlayAsLevel={handlePlayStudioAsLevel}
          />
        </div>
      ) : (
        <>
          <div className="stage-viewport">
            <canvas ref={canvasRef} className="stage-canvas" />

            {/* Floating interactive Synth Rack in Synth Lab mode */}
            {gameSnapshot.mode === 'synth' && (
              <SynthLabPanel
                patch={avSynthPatch}
                bpm={avSynthBpm}
                onChangePatch={(next) => {
                  runtime.setAvSynthPatch(next)
                  setAvSynthPatch(runtime.avSynth.getPatch())
                }}
                onChangeBpm={(nextBpm) => {
                  runtime.setAvSynthBpm(nextBpm)
                  setAvSynthBpm(runtime.avSynth.getBpm())
                }}
              />
            )}

            {/* Initial quiet prompt before first hit in Jam mode */}
            {gameSnapshot.mode === 'jam' && hitCount === 0 && (
              <div className="dormant-prompt" aria-live="polite">
                <h1>Play to awaken the world</h1>
                <p>
                  Play your MIDI drums or MIDI keyboard, press <strong>Space</strong>{' '}
                  (kick), <strong>F / J</strong> (snare), <strong>D / K</strong>{' '}
                  (hi-hat), or tap the pads below.
                </p>
              </div>
            )}
          </div>

          {/* Bottom pad/key strip and live latency/event diagnostics */}
          <footer className="bottom-dock">
        <div className="dock-header">
          <div className="diagnostics-bar">
            {lastEvent ? (
              <>
                <span>
                  Last:{' '}
                  <strong>
                    {lastEvent.instrument === 'piano'
                      ? 'piano'
                      : (lastEvent.voice ?? 'UNMAPPED')}
                  </strong>
                  {lastEvent.midiNote !== undefined
                    ? ` · MIDI ${formatMidiNote(lastEvent.midiNote)}`
                    : ''}
                  {lastEvent.midiChannel !== undefined
                    ? ` (Ch ${lastEvent.midiChannel})`
                    : ''}
                </span>
                <span>Vel: {Math.round(lastEvent.velocity * 100)}%</span>
                <span>Source: {lastEvent.source}</span>
                {dispatchDeltaMs !== null && (
                  <span>Input Δ: {dispatchDeltaMs} ms</span>
                )}
                <span>Hits: {hitCount}</span>
              </>
            ) : (
              <span>Waiting for first hit · Drums &amp; Piano MIDI ready</span>
            )}
          </div>

          <div className="dock-tabs" role="tablist" aria-label="On-screen instrument">
            <button
              type="button"
              role="tab"
              aria-selected={dockMode === 'drums'}
              className={dockMode === 'drums' ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                setDockMode('drums')
              }}
            >
              Drums
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dockMode === 'piano'}
              className={dockMode === 'piano' ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                setDockMode('piano')
              }}
            >
              Piano
            </button>
          </div>
        </div>

        {dockMode === 'drums' ? (
          <canvas
            ref={kitCanvasRef}
            className="kit-dock-canvas"
            role="img"
            aria-label="Interactive top-down drum kit visualization"
            onPointerDown={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              const voice = hitTestSpatialKit({
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
                width: rect.width,
                height: rect.height,
              })
              if (voice) {
                void handleUnlockAudio()
                runtime.triggerPad(voice, 0.88)
              }
            }}
          />
        ) : (
          <div className="piano-strip" role="group" aria-label="Piano keys">
            {ONSCREEN_PIANO_KEYS.map((key) => (
              <button
                key={key.note}
                type="button"
                className={key.sharp ? 'piano-key piano-key-sharp' : 'piano-key'}
                onPointerDown={() => {
                  void handleUnlockAudio()
                  runtime.triggerPianoNoteOn(key.note, 0.82)
                }}
                onPointerUp={() => {
                  runtime.triggerPianoNoteOff(key.note)
                }}
                onPointerLeave={() => {
                  runtime.triggerPianoNoteOff(key.note)
                }}
                onPointerCancel={() => {
                  runtime.triggerPianoNoteOff(key.note)
                }}
              >
                <span>{key.label}</span>
              </button>
            ))}
          </div>
        )}
      </footer>
        </>
      )}

      {levelCompleteOpen && (
        <LevelCompleteModal
          songId={gameSnapshot.songId}
          stats={gameSnapshot.stats}
          progress={gameSnapshot.progress}
          bossName={runtime.game.getActiveRun().section.boss?.name}
          onNextLevel={(nextSongId) => {
            setLevelCompleteOpen(false)
            void handleUnlockAudio().then(() => {
              handleSongChange(nextSongId)
              runtime.game.restart()
              syncGameSnapshot()
            })
          }}
          onReplay={() => {
            setLevelCompleteOpen(false)
            void handleUnlockAudio().then(() => {
              runtime.game.restart()
              syncGameSnapshot()
            })
          }}
          onDismiss={() => {
            setLevelCompleteOpen(false)
          }}
        />
      )}

      {telemetryOpen && (
        <TelemetryDrawer
          store={telemetryStore}
          activeSongId={gameSnapshot.songId}
          onClose={() => {
            setTelemetryOpen(false)
          }}
        />
      )}

      <ControlDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false)
        }}
        midiState={midiState}
        clockSnapshot={clockSnapshot}
        audioState={audioState}
        drumsMuted={drumsMuted}
        pianoMuted={pianoMuted}
        onUnlockAudio={() => {
          void handleUnlockAudio()
        }}
        onToggleDrumsMute={() => {
          const next = !drumsMuted
          runtime.drums.setMuted(next)
          setDrumsMuted(next)
        }}
        onTogglePianoMute={() => {
          const next = !pianoMuted
          runtime.piano.setMuted(next)
          setPianoMuted(next)
        }}
        onCalibrationChange={(offsetMs) => {
          runtime.clock.setCalibrationOffsetMs(offsetMs)
          setClockSnapshot(runtime.clock.now())
        }}
        onConnectMidi={() => {
          void runtime.midi.connect()
        }}
        onSetDeviceRole={(deviceId, role) => {
          runtime.midi.setDeviceRole(deviceId, role)
        }}
        onStartLearn={(voice) => {
          runtime.midi.startMidiLearn(voice)
        }}
        onResetMap={() => {
          runtime.midi.resetNoteMap()
        }}
      />
    </div>
  )
}
