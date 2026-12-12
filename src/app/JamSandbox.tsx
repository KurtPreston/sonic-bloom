import { useEffect, useRef, useState } from 'react'
import {
  DashStage3D,
  TraversalStage3D,
  hitTestSpatialKit,
  type DashSnapshot,
  type ExperienceMode,
  type GameSessionSnapshot,
  type TraversalCameraPreset,
} from '../game'
import { type MidiAdapterState } from '../input'
import { type ClockSnapshot } from '../music-core'
import { listDashLevels } from '../levels'
import { type DashEligibleSong } from '../song'
import { SynthStage3D, type AvSynthPatch } from '../synth'
import { PlaytestTelemetryStore } from '../telemetry/playtestTelemetry'
import { SegmentedControl, ToggleButton } from '../ui'
import { CanvasSizeTracker } from './canvasSizing'
import { ControlDrawer } from './ControlDrawer'
import { DashHud } from './DashHud'
import { DiagnosticsBar } from './DiagnosticsBar'
import { stepAndRenderFrame, type FrameContext } from './frameLoop'
import { GameHud } from './GameHud'
import { JamRuntime } from './jamRuntime'
import { LevelCompleteModal } from './LevelCompleteModal'
import { formatRoutePath, formatRouteTitle, parseRoute, type AppRoute } from './routes'
import { PracticeView } from './practice/PracticeView'
import { StudioView } from './studio/StudioView'
import { useStudioSong } from './studio/useStudioSong'
import { SynthLabPanel } from './SynthLabPanel'
import { TelemetryDrawer } from './TelemetryDrawer'
import { TraversalBanners } from './TraversalBanners'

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
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const dashCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const synthCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const traversal3dRef = useRef<TraversalStage3D | null>(null)
  const dash3dRef = useRef<DashStage3D | null>(null)
  const previewTraversal3dRef = useRef<TraversalStage3D | null>(null)
  const synth3dRef = useRef<SynthStage3D | null>(null)
  const cameraPresetRef = useRef<TraversalCameraPreset>('side')
  const cameraPerspectiveRef = useRef<number>(0)
  const kitCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const [cameraPreset, setCameraPreset] = useState<TraversalCameraPreset>('side')
  const [cameraPerspective, setCameraPerspective] = useState<number>(0)
  const [practiceLevelId, setPracticeLevelId] = useState<string | undefined>(
    () => parseRoute(window.location.pathname).levelId,
  )
  const [runtime] = useState(() => {
    const rt = new JamRuntime()
    const initialRoute = parseRoute(window.location.pathname)
    if (initialRoute.mode === 'traversal' && initialRoute.songId) {
      rt.game.setTraversalSong(initialRoute.songId)
    } else if (initialRoute.mode === 'dash' && initialRoute.songId) {
      rt.setDashSongById(initialRoute.songId)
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
  const [dashSnapshot, setDashSnapshot] = useState<DashSnapshot>(
    runtime.dash.getSnapshot(),
  )
  const [dashSongs, setDashSongs] = useState<readonly DashEligibleSong[]>(() =>
    listDashLevels(),
  )
  const [hasFirstHit, setHasFirstHit] = useState(false)
  const [fps, setFps] = useState<number | null>(null)
  const {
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
  } = useStudioSong({ runtime, handleUnlockAudio: () => handleUnlockAudio() })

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
        } else if (runtime.game.getMode() === 'dash') {
          const snap = runtime.dash.getSnapshot()
          if (snap.running) {
            runtime.dash.pause()
            setDashSnapshot(runtime.dash.getSnapshot())
          } else if (snap.paused) {
            void runtime.unlockAudio().then(() => {
              setAudioState(runtime.clock.getState())
              setClockSnapshot(runtime.clock.now())
              runtime.dash.resume()
              setDashSnapshot(runtime.dash.getSnapshot())
            })
          }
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
        if (runtime.game.getMode() === 'dash') {
          const snap = runtime.dash.getSnapshot()
          if (snap.paused) {
            event.preventDefault()
            void runtime.unlockAudio().then(() => {
              setAudioState(runtime.clock.getState())
              setClockSnapshot(runtime.clock.now())
              runtime.dash.resume()
              setDashSnapshot(runtime.dash.getSnapshot())
            })
          } else if (!snap.running) {
            event.preventDefault()
            void runtime.unlockAudio().then(() => {
              setAudioState(runtime.clock.getState())
              setClockSnapshot(runtime.clock.now())
              runtime.dash.restart()
              setDashSnapshot(runtime.dash.getSnapshot())
            })
          }
          return
        }
        if (
          runtime.game.getMode() === 'jam' ||
          runtime.game.getMode() === 'synth' ||
          runtime.game.getMode() === 'studio' ||
          runtime.game.getMode() === 'practice'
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
      } else if (route.mode === 'dash') {
        setDashSongs(listDashLevels())
        if (route.songId) {
          runtime.setDashSongById(route.songId)
        }
      }
      setPracticeLevelId(route.mode === 'practice' ? route.levelId : undefined)
      runtime.game.setMode(route.mode)
      runtime.syncInputMode(route.mode)
      if (route.mode === 'synth') {
        setDockMode('piano')
      } else if (route.mode === 'dash') {
        const roles = runtime.dash.getRoles()
        setDockMode(roles.melody === 'human' && roles.drums === 'ai' ? 'piano' : 'drums')
      }
      const canonical = formatRoutePath(route)
      if (replaceCanonical && window.location.pathname !== canonical) {
        window.history.replaceState(null, '', canonical)
      }
      document.title = formatRouteTitle(route)
      setGameSnapshot(runtime.game.getSnapshot())
      setDashSnapshot(runtime.dash.getSnapshot())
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

  const syncDashSnapshot = () => {
    setDashSnapshot(runtime.dash.getSnapshot())
  }

  const pushRoute = (route: AppRoute) => {
    const path = formatRoutePath(route)
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path)
    }
    document.title = formatRouteTitle(route)
  }

  const handleModeChange = (mode: ExperienceMode) => {
    if (mode === 'dash') {
      setDashSongs(listDashLevels())
    }
    runtime.game.setMode(mode)
    runtime.syncInputMode(mode)
    if (mode !== 'studio') {
      setStudioAuditioning(false)
      setStudioPlayheadMeasure(null)
    }
    if (mode === 'synth') {
      setDockMode('piano')
    } else if (mode === 'dash') {
      const roles = runtime.dash.getRoles()
      setDockMode(roles.melody === 'human' && roles.drums === 'ai' ? 'piano' : 'drums')
    }
    const snapshot = runtime.game.getSnapshot()
    const dashSnap = runtime.dash.getSnapshot()
    pushRoute({
      mode,
      songId:
        mode === 'traversal'
          ? snapshot.songId
          : mode === 'dash'
            ? dashSnap.songId
            : undefined,
      levelId: mode === 'practice' ? practiceLevelId : undefined,
    })
    setGameSnapshot(snapshot)
    setDashSnapshot(dashSnap)
  }

  const handleDashSongChange = (songId: string) => {
    const loaded = runtime.setDashSongById(songId)
    if (loaded) {
      pushRoute({ mode: 'dash', songId: loaded.project.id })
    }
    syncDashSnapshot()
  }

  const handleSelectPracticeLevel = (levelId: string) => {
    setPracticeLevelId(levelId)
    pushRoute({ mode: 'practice', levelId })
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
        setHasFirstHit(true)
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
    let loopActive = true
    const sizeTracker = new CanvasSizeTracker()
    const frame: FrameContext = {
      runtime,
      canvasRef,
      traversal3dRef,
      dash3dRef,
      previewTraversal3dRef,
      synth3dRef,
      cameraPresetRef,
      cameraPerspectiveRef,
      kitCanvasRef,
      sizeTracker,
      setStudioPlayheadMeasure,
      setGameSnapshot,
      setDashSnapshot,
      onFpsSample: setFps,
      scopeBuffer: new Float32Array(256),
      hudSyncAccumulator: 0,
      fpsAccumulatorSec: 0,
      fpsFrameCount: 0,
    }

    const renderLoop = (nowMs: number) => {
      if (!loopActive) {
        return
      }
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000)
      lastFrameMs = nowMs

      stepAndRenderFrame(frame, dtSec)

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
      if (runtime.dash.getSnapshot().running) {
        runtime.dash.pause()
        setDashSnapshot(runtime.dash.getSnapshot())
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
      sizeTracker.disconnect()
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

  // Mount and dispose the Three.js WebGL stage whenever Traversal mode is active
  const isTraversalMode = gameSnapshot.mode === 'traversal'
  useEffect(() => {
    if (!isTraversalMode) {
      return
    }
    const canvas = webglCanvasRef.current
    if (!canvas) {
      return
    }
    const stage = new TraversalStage3D(canvas)
    traversal3dRef.current = stage
    return () => {
      traversal3dRef.current = null
      stage.dispose()
    }
  }, [isTraversalMode])

  // Mount and dispose the Three.js Dash WebGL stage whenever Dash mode is active
  const isDashMode = gameSnapshot.mode === 'dash'
  useEffect(() => {
    if (!isDashMode) {
      return
    }
    const canvas = dashCanvasRef.current
    if (!canvas) {
      return
    }
    const stage = new DashStage3D(canvas)
    dash3dRef.current = stage
    return () => {
      dash3dRef.current = null
      stage.dispose()
    }
  }, [isDashMode])

  // Mount and dispose the Three.js preview stage whenever Studio mode is active
  const isStudioMode = gameSnapshot.mode === 'studio'
  useEffect(() => {
    if (!isStudioMode) {
      return
    }
    const canvas = previewCanvasRef.current
    if (!canvas) {
      return
    }
    const stage = new TraversalStage3D(canvas)
    previewTraversal3dRef.current = stage
    return () => {
      previewTraversal3dRef.current = null
      stage.dispose()
    }
  }, [isStudioMode])

  // Mount and dispose the Three.js Synth Lab stage whenever Synth Lab mode is active
  const isSynthMode = gameSnapshot.mode === 'synth'
  useEffect(() => {
    if (!isSynthMode) {
      return
    }
    const canvas = synthCanvasRef.current
    if (!canvas) {
      return
    }
    const stage = new SynthStage3D(canvas)
    synth3dRef.current = stage
    return () => {
      synth3dRef.current = null
      stage.dispose()
    }
  }, [isSynthMode])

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

  return (
    <div className="sandbox-shell">
      {/* Row 1: App bar (mode switcher, audio/MIDI status, drawers) */}
      <header className="top-bar">
        <div className="brand">
          <span className="brand-title">Sonic Bloom</span>
          <SegmentedControl<ExperienceMode | 'models'>
            role="tablist"
            ariaLabel="Experience mode"
            value={gameSnapshot.mode}
            onChange={(nextMode) => {
              if (nextMode === 'models') {
                window.location.assign('/models')
                return
              }
              handleModeChange(nextMode)
            }}
            options={[
              { value: 'jam', label: 'Jam' },
              { value: 'synth', label: 'Synth Lab' },
              { value: 'studio', label: 'Studio' },
              { value: 'practice', label: 'Practice' },
              { value: 'traversal', label: 'Traversal' },
              { value: 'dash', label: 'Dash' },
              { value: 'models', label: 'Models' },
            ]}
          />
        </div>

        <div className="top-actions">
          <ToggleButton
            tone={audioState === 'running' ? 'ok' : 'warn'}
            onClick={() => {
              void handleUnlockAudio()
            }}
          >
            {audioState === 'running'
              ? drumsMuted && pianoMuted
                ? 'Audio: Muted'
                : 'Audio: Live'
              : 'Click to Enable Audio'}
          </ToggleButton>

          <ToggleButton
            tone={
              midiState.status === 'ready' && midiState.devices.length > 0
                ? 'ok'
                : 'default'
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
          </ToggleButton>

          <ToggleButton
            active={telemetryOpen}
            onClick={() => {
              setTelemetryOpen((open) => !open)
            }}
          >
            Telemetry
          </ToggleButton>

          <ToggleButton
            active={drawerOpen}
            onClick={() => {
              setClockSnapshot(runtime.clock.now())
              setDrawerOpen((open) => !open)
            }}
          >
            Setup &amp; Calibration
          </ToggleButton>
        </div>
      </header>

      {/* Gameplay HUD for Traversal and Boss Echo */}
      <GameHud
        snapshot={gameSnapshot}
        cameraPreset={cameraPreset}
        onCameraPresetChange={(preset) => {
          cameraPresetRef.current = preset
          setCameraPreset(preset)
        }}
        cameraPerspective={cameraPerspective}
        onCameraPerspectiveChange={(perspective) => {
          cameraPerspectiveRef.current = perspective
          setCameraPerspective(perspective)
        }}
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
        onDifficultyChange={(difficulty) => {
          runtime.game.setDifficulty(difficulty)
          runtime.dash.setDifficulty(difficulty)
          syncGameSnapshot()
          syncDashSnapshot()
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

      {/* Floating Dash co-op HUD */}
      {isDashMode && (
        <DashHud
          snapshot={dashSnapshot}
          songs={dashSongs}
          cameraPreset={cameraPreset}
          onCameraPresetChange={(preset) => {
            cameraPresetRef.current = preset
            setCameraPreset(preset)
          }}
          cameraPerspective={cameraPerspective}
          onCameraPerspectiveChange={(perspective) => {
            cameraPerspectiveRef.current = perspective
            setCameraPerspective(perspective)
          }}
          onPlayOrRestart={() => {
            void handleUnlockAudio().then(() => {
              runtime.dash.restart()
              syncDashSnapshot()
            })
          }}
          onPause={() => {
            runtime.dash.pause()
            syncDashSnapshot()
          }}
          onResume={() => {
            void handleUnlockAudio().then(() => {
              runtime.dash.resume()
              syncDashSnapshot()
            })
          }}
          onStop={() => {
            runtime.dash.stop()
            syncDashSnapshot()
          }}
          onSongChange={handleDashSongChange}
          onRolesChange={(roles) => {
            runtime.dash.setRoles({ ...runtime.dash.getRoles(), ...roles })
            runtime.syncInputMode('dash')
            const updated = runtime.dash.getRoles()
            if (updated.melody === 'human' && updated.drums === 'ai') {
              setDockMode('piano')
            } else if (updated.drums === 'human' && updated.melody === 'ai') {
              setDockMode('drums')
            }
            syncDashSnapshot()
          }}
          onDifficultyChange={(difficulty) => {
            runtime.dash.setDifficulty(difficulty)
            runtime.game.setDifficulty(difficulty)
            syncDashSnapshot()
            syncGameSnapshot()
          }}
          onBpmChange={(bpm) => {
            runtime.dash.setBpm(bpm)
            syncDashSnapshot()
          }}
        />
      )}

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
            previewPanel={<canvas ref={previewCanvasRef} className="studio-preview-canvas" />}
          />
        </div>
      ) : gameSnapshot.mode === 'practice' ? (
        <div className="stage-viewport">
          <PracticeView
            runtime={runtime}
            levelId={practiceLevelId}
            onSelectLevel={handleSelectPracticeLevel}
          />
        </div>
      ) : (
        <>
          <div className="stage-viewport">
            {isTraversalMode ? (
              <>
                <canvas
                  key="traversal-webgl"
                  ref={webglCanvasRef}
                  className="stage-canvas"
                />
                <TraversalBanners snapshot={gameSnapshot} />
              </>
            ) : isDashMode ? (
              <canvas
                key="dash-webgl"
                ref={dashCanvasRef}
                className="stage-canvas"
              />
            ) : isSynthMode ? (
              <canvas
                key="synth-webgl"
                ref={synthCanvasRef}
                className="stage-canvas"
              />
            ) : (
              <canvas
                key="stage-2d"
                ref={canvasRef}
                className="stage-canvas"
              />
            )}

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
            {gameSnapshot.mode === 'jam' && !hasFirstHit && (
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
          <DiagnosticsBar bus={runtime.bus} fps={fps} />

          <SegmentedControl
            role="tablist"
            ariaLabel="On-screen instrument"
            value={dockMode}
            onChange={setDockMode}
            options={[
              { value: 'drums', label: 'Drums' },
              { value: 'piano', label: 'Piano' },
            ]}
          />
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
