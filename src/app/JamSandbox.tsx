import { useEffect, useRef, useState } from 'react'
import { formatMidiNote, type MidiAdapterState } from '../input'
import {
  DRUM_VOICES,
  type ClockSnapshot,
  type PerformanceEvent,
} from '../music-core'
import { renderStage } from '../visual'
import { ControlDrawer } from './ControlDrawer'
import { JamRuntime } from './jamRuntime'

function formatKeyHint(code: string): string {
  if (code === 'Space') {
    return 'Space'
  }
  return code.startsWith('Key') ? code.slice(3) : code
}

// Main Wave 1 Jam Sandbox integrating Canvas 2D visuals, Web Audio, Web MIDI, and diagnostics
export function JamSandbox() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const runtimeRef = useRef<JamRuntime | null>(null)

  if (!runtimeRef.current) {
    runtimeRef.current = new JamRuntime()
  }
  const runtime = runtimeRef.current

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [audioState, setAudioState] = useState<AudioContextState | 'uninitialized'>(
    runtime.clock.getState(),
  )
  const [audioMuted, setAudioMuted] = useState(false)
  const [midiState, setMidiState] = useState<MidiAdapterState>(
    runtime.midi.getState(),
  )
  const [clockSnapshot, setClockSnapshot] = useState<ClockSnapshot>(
    runtime.clock.now(),
  )
  const [lastEvent, setLastEvent] = useState<PerformanceEvent | null>(null)
  const [hitCount, setHitCount] = useState(0)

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

    let rafId = 0
    let lastFrameMs = performance.now()

    const renderLoop = (nowMs: number) => {
      const dtSec = (nowMs - lastFrameMs) / 1000
      lastFrameMs = nowMs

      runtime.stage.step(dtSec)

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
          renderStage({
            ctx,
            width: rect.width,
            height: rect.height,
            state: runtime.stage,
          })
          ctx.restore()
        }
      }

      rafId = window.requestAnimationFrame(renderLoop)
    }

    rafId = window.requestAnimationFrame(renderLoop)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('keydown', unlockOnGesture)
      window.removeEventListener('pointerdown', unlockOnGesture)
      unsubMidi()
      unsubBus()
      runtime.dispose()
      runtimeRef.current = null
    }
  }, [runtime])

  const midiBadge =
    midiState.status === 'ready'
      ? `MIDI: ${midiState.devices.length} connected`
      : midiState.status === 'unsupported'
        ? 'MIDI: Unavailable'
        : 'MIDI: Connect'

  const dispatchDeltaMs = lastEvent
    ? Math.max(0, lastEvent.receivedAtMs - lastEvent.realTimeMs).toFixed(1)
    : null

  return (
    <div className="sandbox-shell">
      <canvas ref={canvasRef} className="stage-canvas" />

      {/* Floating top HUD */}
      <header className="top-bar">
        <div className="brand">
          <span className="brand-title">Sonic Bloom</span>
          <span className="brand-tag">Wave 1 · Jam Sandbox</span>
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
              ? audioMuted
                ? 'Audio: Muted (Kit)'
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
              if (midiState.status === 'idle') {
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
              setClockSnapshot(runtime.clock.now())
              setDrawerOpen((open) => !open)
            }}
          >
            Setup &amp; Calibration
          </button>
        </div>
      </header>

      {/* Initial quiet prompt before first hit */}
      {hitCount === 0 && (
        <div className="dormant-prompt" aria-live="polite">
          <h1>Play to awaken the world</h1>
          <p>
            Strike your MIDI drum kit, press <strong>Space</strong> (kick),{' '}
            <strong>F / J</strong> (snare), <strong>D / K</strong> (hi-hat), or
            tap a pad below. Hold <strong>Shift</strong> for ghost notes.
          </p>
        </div>
      )}

      {/* Bottom pad strip and live latency/event diagnostics */}
      <footer className="bottom-dock">
        <div className="diagnostics-bar">
          {lastEvent ? (
            <>
              <span>
                Last:{' '}
                <strong>
                  {lastEvent.voice ?? 'UNMAPPED'}
                </strong>
                {lastEvent.midiNote !== undefined
                  ? ` · MIDI ${formatMidiNote(lastEvent.midiNote)}`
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
            <span>Waiting for first hit · Latency telemetry active</span>
          )}
        </div>

        <div className="pad-strip" role="group" aria-label="Drum pads">
          {DRUM_VOICES.map((info) => (
            <button
              key={info.voice}
              type="button"
              className="drum-pad"
              style={{ borderColor: info.color }}
              onPointerDown={() => {
                void handleUnlockAudio()
                runtime.triggerPad(info.voice, 0.88)
              }}
            >
              <span className="pad-name">{info.shortLabel}</span>
              <span className="pad-key">
                {formatKeyHint(info.defaultKeyCodes[0] ?? '')}
              </span>
            </button>
          ))}
        </div>
      </footer>

      <ControlDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false)
        }}
        midiState={midiState}
        clockSnapshot={clockSnapshot}
        audioState={audioState}
        audioMuted={audioMuted}
        onUnlockAudio={() => {
          void handleUnlockAudio()
        }}
        onToggleMute={() => {
          const next = !audioMuted
          runtime.drums.setMuted(next)
          setAudioMuted(next)
        }}
        onCalibrationChange={(offsetMs) => {
          runtime.clock.setCalibrationOffsetMs(offsetMs)
          setClockSnapshot(runtime.clock.now())
        }}
        onConnectMidi={() => {
          void runtime.midi.connect()
        }}
        onSelectMidiDevice={(deviceId) => {
          runtime.midi.setSelectedDeviceId(deviceId)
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
