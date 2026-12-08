import { useCallback, useEffect, useRef, useState } from 'react'
import type { SheetMusicAttemptOutcome, SheetMusicSnapshot } from '../../game/sheetMusic'
import { loadLevelProject, type RegisteredLevel } from '../../levels'
import { compileSongToChart } from '../../song'
import type { JamRuntime } from '../jamRuntime'
import {
  DEFAULT_KEYBOARD_OCTAVE,
  clampKeyboardOctave,
  keyCodeToMidi,
  octaveShiftForCode,
} from './keyboardMap'
import { createPracticeAudio } from './practiceAudio'
import {
  DEFAULT_PRACTICE_SETTINGS,
  PracticeController,
  type PracticeSettings,
} from './practiceController'

const HUD_SYNC_SEC = 0.08
const KEYBOARD_VELOCITY = 0.8

export type PracticeLoadStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface PracticeSession {
  readonly status: PracticeLoadStatus
  readonly error: string | null
  readonly controller: PracticeController | null
  readonly snapshot: SheetMusicSnapshot | null
  readonly settings: PracticeSettings
  readonly playing: boolean
  readonly pressedMidi: readonly number[]
  readonly lastOutcome: SheetMusicAttemptOutcome | null
  readonly octave: number
  readonly togglePlay: () => void
  readonly restart: (sectionIndex?: number) => void
  readonly updateSettings: (patch: Partial<PracticeSettings>) => void
  readonly shiftOctave: (delta: number) => void
}

function isTypingTarget(target: EventTarget | null): boolean {
  const tag = (target as HTMLElement | null)?.tagName
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON'
}

// Owns the PracticeController lifecycle, rAF beat clock, MIDI/keyboard input, and HUD snapshot state
export function usePracticeSession(runtime: JamRuntime, level: RegisteredLevel | null): PracticeSession {
  const [status, setStatus] = useState<PracticeLoadStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [controller, setController] = useState<PracticeController | null>(null)
  const [snapshot, setSnapshot] = useState<SheetMusicSnapshot | null>(null)
  const [settings, setSettings] = useState<PracticeSettings>(DEFAULT_PRACTICE_SETTINGS)
  const [playing, setPlaying] = useState(false)
  const [pressedMidi, setPressedMidi] = useState<readonly number[]>([])
  const [lastOutcome, setLastOutcome] = useState<SheetMusicAttemptOutcome | null>(null)
  const [octave, setOctave] = useState(DEFAULT_KEYBOARD_OCTAVE)
  const octaveRef = useRef(octave)
  const controllerRef = useRef<PracticeController | null>(null)
  const settingsRef = useRef(settings)

  // Load and compile the selected level into a fresh controller
  useEffect(() => {
    let cancelled = false
    if (!level) {
      setStatus('idle')
      setController(null)
      setSnapshot(null)
      return undefined
    }
    setStatus('loading')
    setError(null)
    setLastOutcome(null)
    loadLevelProject(level)
      .then((project) => {
        if (cancelled) {
          return
        }
        const next = new PracticeController({
          chart: compileSongToChart(project),
          audio: createPracticeAudio(runtime),
        })
        next.updateSettings(settingsRef.current)
        controllerRef.current = next
        setController(next)
        setSnapshot(next.getSnapshot())
        setPlaying(false)
        setStatus('ready')
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Failed to load level')
          setStatus('error')
        }
      })
    return () => {
      cancelled = true
      controllerRef.current?.dispose()
      controllerRef.current = null
    }
  }, [level, runtime])

  // Drive the beat clock and mirror snapshot state into React at ~12Hz
  useEffect(() => {
    if (!controller) {
      return undefined
    }
    let last = performance.now()
    let sinceSync = 0
    let frame = requestAnimationFrame(function tick(now) {
      const dtSec = Math.min(0.1, (now - last) / 1000)
      last = now
      const outcomes = controller.tick(dtSec)
      const finished = outcomes[outcomes.length - 1]
      if (finished) {
        setLastOutcome(finished)
      }
      sinceSync += dtSec
      if (sinceSync >= HUD_SYNC_SEC || finished) {
        sinceSync = 0
        setSnapshot(controller.getSnapshot())
        setPlaying(controller.isPlaying())
      }
      frame = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [controller])

  // Route pitched Web MIDI / keyboard / pointer notes into grading and live highlighting
  useEffect(() => {
    return runtime.bus.subscribe((event) => {
      if (event.instrument !== 'piano' || event.midiNote === undefined) {
        return
      }
      const midiNote = event.midiNote
      if (event.kind === 'note-on' && event.velocity > 0) {
        setPressedMidi((held) => (held.includes(midiNote) ? held : [...held, midiNote]))
        controllerRef.current?.noteOn(midiNote, performance.now() - event.realTimeMs)
      } else if (event.kind === 'note-off') {
        setPressedMidi((held) => held.filter((note) => note !== midiNote))
      }
    })
  }, [runtime])

  const togglePlay = useCallback(() => {
    const active = controllerRef.current
    if (!active) {
      return
    }
    if (active.isPlaying()) {
      active.pause()
    } else {
      void runtime.unlockAudio().then(() => {
        active.play()
        setPlaying(true)
      })
    }
    setPlaying(active.isPlaying())
  }, [runtime])

  const restart = useCallback((sectionIndex?: number) => {
    const active = controllerRef.current
    if (!active) {
      return
    }
    active.restart(sectionIndex)
    setLastOutcome(null)
    setSnapshot(active.getSnapshot())
    setPlaying(false)
  }, [])

  const updateSettings = useCallback((patch: Partial<PracticeSettings>) => {
    const next = { ...settingsRef.current, ...patch }
    settingsRef.current = next
    setSettings(next)
    controllerRef.current?.updateSettings(patch)
    if (controllerRef.current) {
      setSnapshot(controllerRef.current.getSnapshot())
    }
  }, [])

  const shiftOctave = useCallback((delta: number) => {
    const next = clampKeyboardOctave(octaveRef.current + delta)
    octaveRef.current = next
    setOctave(next)
  }, [])

  // Computer-keyboard piano fallback (A-row/W-row), Z/X octave shift, Space to play/pause
  useEffect(() => {
    const held = new Map<string, number>()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) {
        return
      }
      const shift = octaveShiftForCode(event.code)
      if (shift !== 0) {
        if (!event.repeat) {
          shiftOctave(shift)
        }
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (!event.repeat) {
          togglePlay()
        }
        return
      }
      const midi = keyCodeToMidi(event.code, octaveRef.current)
      if (midi === null || event.repeat || held.has(event.code)) {
        return
      }
      event.preventDefault()
      held.set(event.code, midi)
      void runtime.unlockAudio()
      runtime.triggerPianoNoteOn(midi, KEYBOARD_VELOCITY)
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      const midi = held.get(event.code)
      if (midi !== undefined) {
        held.delete(event.code)
        runtime.triggerPianoNoteOff(midi)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      for (const midi of held.values()) {
        runtime.triggerPianoNoteOff(midi)
      }
    }
  }, [runtime, shiftOctave, togglePlay])

  return {
    status,
    error,
    controller,
    snapshot,
    settings,
    playing,
    pressedMidi,
    lastOutcome,
    octave,
    togglePlay,
    restart,
    updateSettings,
    shiftOctave,
  }
}
