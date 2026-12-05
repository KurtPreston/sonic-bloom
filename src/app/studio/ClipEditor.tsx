import { useEffect, useRef, useState } from 'react'
import { DRUM_VOICE_BY_ID, type DrumVoice } from '../../music-core'
import { SYNTH_RENDER_MODES, type SynthVisualRenderMode } from '../../synth'
import type {
  ArpeggiatorClip,
  ControllerClip,
  DrumGridClip,
  PianoRollClip,
  SongClip,
} from '../../song'

interface ClipEditorProps {
  readonly clip: SongClip
  readonly readOnly: boolean
  readonly progress: number | null
  readonly onUpdateClip: (nextClip: SongClip) => void
  readonly onClose: () => void
}

const EDITOR_DRUM_VOICES: readonly DrumVoice[] = [
  'crash',
  'hihat-open',
  'hihat-closed',
  'tom-high',
  'snare',
  'kick',
]

// Chord-tone rows from high to low for the Arpeggiator grid
const ARP_ROWS: readonly {
  readonly label: string
  readonly degree: number
  readonly octaveOffset: number
}[] = [
  { label: '7th +1', degree: 3, octaveOffset: 1 },
  { label: '5th +1', degree: 2, octaveOffset: 1 },
  { label: '3rd +1', degree: 1, octaveOffset: 1 },
  { label: 'Root +1', degree: 0, octaveOffset: 1 },
  { label: '7th', degree: 3, octaveOffset: 0 },
  { label: '5th', degree: 2, octaveOffset: 0 },
  { label: '3rd', degree: 1, octaveOffset: 0 },
  { label: 'Root', degree: 0, octaveOffset: 0 },
  { label: '5th -1', degree: 2, octaveOffset: -1 },
  { label: 'Root -1', degree: 0, octaveOffset: -1 },
]

// C4-C5 diatonic-friendly rows for the lightweight Piano Roll editor
const PIANO_ROWS: readonly { readonly label: string; readonly midi: number }[] = [
  { label: 'C5', midi: 72 },
  { label: 'B4', midi: 71 },
  { label: 'A4', midi: 69 },
  { label: 'G4', midi: 67 },
  { label: 'F4', midi: 65 },
  { label: 'E4', midi: 64 },
  { label: 'D4', midi: 62 },
  { label: 'C4', midi: 60 },
]

// Contextual bottom editor for Drum Grid, Arpeggiator, Piano Roll, and Controller clips
export function ClipEditor({
  clip,
  readOnly,
  progress,
  onUpdateClip,
  onClose,
}: ClipEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const [customHeightPx, setCustomHeightPx] = useState<number | null>(null)
  const [resizing, setResizing] = useState(false)
  const dragRef = useRef<{
    readonly startY: number
    readonly startHeight: number
    readonly maxHeight: number
  } | null>(null)

  const steps = Math.max(8, clip.lengthMeasures * 8)
  const activeStepIdx =
    progress !== null ? Math.min(steps - 1, Math.floor(progress * steps)) : -1

  // Handle vertical drag-resizing of the clip editor panel
  useEffect(() => {
    if (!resizing) {
      return
    }
    const handlePointerMove = (event: PointerEvent) => {
      const state = dragRef.current
      if (!state) {
        return
      }
      const deltaY = state.startY - event.clientY
      const nextHeight = Math.max(
        120,
        Math.min(state.maxHeight, Math.round(state.startHeight + deltaY)),
      )
      setCustomHeightPx(nextHeight)
    }
    const handlePointerUp = () => {
      dragRef.current = null
      setResizing(false)
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [resizing])

  const safeUpdate = (nextClip: SongClip) => {
    if (readOnly) {
      return
    }
    onUpdateClip(nextClip)
  }

  // Smooth vertical progress line aligned over the step-cell track (60px label + 8px gap)
  const renderClipPlayhead = () => {
    if (progress === null) {
      return null
    }
    return (
      <div
        className="studio-clip-playhead"
        style={{ left: `calc(68px + (100% - 68px) * ${progress})` }}
      />
    )
  }

  const renderDrumGrid = (drumClip: DrumGridClip) => {
    const toggleHit = (voice: DrumVoice, stepIdx: number) => {
      const beat = stepIdx * 0.5
      const exists = drumClip.notes.some(
        (n) => n.voice === voice && Math.abs(n.beat - beat) < 0.01,
      )
      const nextNotes = exists
        ? drumClip.notes.filter(
            (n) => !(n.voice === voice && Math.abs(n.beat - beat) < 0.01),
          )
        : [
            ...drumClip.notes,
            {
              id: `d-${Date.now().toString(36)}-${stepIdx}`,
              beat,
              voice,
              velocity: beat % 1 === 0 ? 0.9 : 0.72,
              accent: beat === 0 || voice === 'snare',
            },
          ].sort((a, b) => a.beat - b.beat)
      onUpdateClip({ ...drumClip, notes: nextNotes })
    }

    return (
      <div className="studio-step-grid">
        {renderClipPlayhead()}
        {EDITOR_DRUM_VOICES.map((voice) => {
          const info = DRUM_VOICE_BY_ID[voice]
          return (
            <div key={voice} className="studio-step-row">
              <span className="studio-step-label" style={{ color: info.color }}>
                {info.shortLabel}
              </span>
              <div className="studio-step-cells">
                {Array.from({ length: steps }, (_, stepIdx) => {
                  const beat = stepIdx * 0.5
                  const active = drumClip.notes.some(
                    (n) => n.voice === voice && Math.abs(n.beat - beat) < 0.01,
                  )
                  return (
                    <button
                      key={stepIdx}
                      type="button"
                      className={`studio-step-cell ${active ? 'active' : ''} ${
                        stepIdx === activeStepIdx ? 'playing-step' : ''
                      } ${
                        stepIdx % 8 === 0 ? 'bar-start' : stepIdx % 2 === 0 ? 'beat-start' : ''
                      }`}
                      style={active ? { background: info.color } : undefined}
                      onClick={() => toggleHit(voice, stepIdx)}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderArpGrid = (arpClip: ArpeggiatorClip) => {
    const toggleNote = (degree: number, octaveOffset: number, stepIdx: number) => {
      const beat = stepIdx * 0.5
      const exists = arpClip.notes.some(
        (n) =>
          n.degree === degree &&
          n.octaveOffset === octaveOffset &&
          Math.abs(n.beat - beat) < 0.01,
      )
      const nextNotes = exists
        ? arpClip.notes.filter(
            (n) =>
              !(
                n.degree === degree &&
                n.octaveOffset === octaveOffset &&
                Math.abs(n.beat - beat) < 0.01
              ),
          )
        : [
            ...arpClip.notes,
            {
              id: `a-${Date.now().toString(36)}-${stepIdx}`,
              beat,
              durationBeats: 0.45,
              degree,
              octaveOffset,
              velocity: 0.8,
            },
          ].sort((a, b) => a.beat - b.beat)
      onUpdateClip({ ...arpClip, notes: nextNotes })
    }

    return (
      <div className="studio-step-grid">
        {renderClipPlayhead()}
        {ARP_ROWS.map((row) => (
          <div key={row.label} className="studio-step-row">
            <span className="studio-step-label">{row.label}</span>
            <div className="studio-step-cells">
              {Array.from({ length: steps }, (_, stepIdx) => {
                const beat = stepIdx * 0.5
                const active = arpClip.notes.some(
                  (n) =>
                    n.degree === row.degree &&
                    n.octaveOffset === row.octaveOffset &&
                    Math.abs(n.beat - beat) < 0.01,
                )
                return (
                  <button
                    key={stepIdx}
                    type="button"
                    className={`studio-step-cell ${active ? 'active' : ''} ${
                      stepIdx === activeStepIdx ? 'playing-step' : ''
                    } ${
                      stepIdx % 8 === 0 ? 'bar-start' : stepIdx % 2 === 0 ? 'beat-start' : ''
                    }`}
                    style={active ? { background: arpClip.color } : undefined}
                    onClick={() => toggleNote(row.degree, row.octaveOffset, stepIdx)}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const renderPianoRoll = (pianoClip: PianoRollClip) => {
    const toggleNote = (midiNote: number, stepIdx: number) => {
      const beat = stepIdx * 0.5
      const exists = pianoClip.notes.some(
        (n) => n.midiNote === midiNote && Math.abs(n.beat - beat) < 0.01,
      )
      const nextNotes = exists
        ? pianoClip.notes.filter(
            (n) => !(n.midiNote === midiNote && Math.abs(n.beat - beat) < 0.01),
          )
        : [
            ...pianoClip.notes,
            {
              id: `p-${Date.now().toString(36)}-${stepIdx}`,
              beat,
              durationBeats: 0.45,
              midiNote,
              velocity: 0.8,
            },
          ].sort((a, b) => a.beat - b.beat)
      onUpdateClip({ ...pianoClip, notes: nextNotes })
    }

    return (
      <div className="studio-step-grid">
        {renderClipPlayhead()}
        {PIANO_ROWS.map((row) => (
          <div key={row.midi} className="studio-step-row">
            <span className="studio-step-label">{row.label}</span>
            <div className="studio-step-cells">
              {Array.from({ length: steps }, (_, stepIdx) => {
                const beat = stepIdx * 0.5
                const active = pianoClip.notes.some(
                  (n) => n.midiNote === row.midi && Math.abs(n.beat - beat) < 0.01,
                )
                return (
                  <button
                    key={stepIdx}
                    type="button"
                    className={`studio-step-cell ${active ? 'active' : ''} ${
                      stepIdx === activeStepIdx ? 'playing-step' : ''
                    } ${
                      stepIdx % 8 === 0 ? 'bar-start' : stepIdx % 2 === 0 ? 'beat-start' : ''
                    }`}
                    style={active ? { background: pianoClip.color } : undefined}
                    onClick={() => toggleNote(row.midi, stepIdx)}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const renderControllerEditor = (ctrlClip: ControllerClip) => {
    const cutoff = ctrlClip.override.filter?.cutoffHz
    const lfoEnabled = ctrlClip.override.lfo?.enabled
    const lfoDepth = ctrlClip.override.lfo?.depth
    const visualMode = ctrlClip.override.visual?.renderMode

    return (
      <div className="studio-ctrl-editor">
        <label className="studio-ctrl-field">
          <span>Ramp ({ctrlClip.rampBeats} beats)</span>
          <input
            type="range"
            min={0}
            max={8}
            step={0.5}
            value={ctrlClip.rampBeats}
            onChange={(e) =>
              onUpdateClip({ ...ctrlClip, rampBeats: Number(e.target.value) })
            }
          />
        </label>

        <label className="studio-ctrl-field">
          <span>Filter Cutoff ({cutoff ? `${Math.round(cutoff)} Hz` : 'unchanged'})</span>
          <input
            type="range"
            min={200}
            max={10000}
            step={50}
            value={cutoff ?? 2400}
            onChange={(e) =>
              onUpdateClip({
                ...ctrlClip,
                override: {
                  ...ctrlClip.override,
                  filter: {
                    ...ctrlClip.override.filter,
                    cutoffHz: Number(e.target.value),
                  },
                },
              })
            }
          />
        </label>

        <label className="studio-ctrl-field">
          <span>LFO Depth ({lfoDepth !== undefined ? `${Math.round(lfoDepth * 100)}%` : 'unchanged'})</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={lfoDepth ?? 0.3}
            onChange={(e) =>
              onUpdateClip({
                ...ctrlClip,
                override: {
                  ...ctrlClip.override,
                  lfo: {
                    ...ctrlClip.override.lfo,
                    enabled: Number(e.target.value) > 0,
                    depth: Number(e.target.value),
                  },
                },
              })
            }
          />
        </label>

        <label className="studio-ctrl-field">
          <span>LFO State</span>
          <select
            className="studio-select"
            value={lfoEnabled === undefined ? 'keep' : lfoEnabled ? 'on' : 'off'}
            onChange={(e) => {
              const val = e.target.value
              onUpdateClip({
                ...ctrlClip,
                override: {
                  ...ctrlClip.override,
                  lfo:
                    val === 'keep'
                      ? undefined
                      : { ...ctrlClip.override.lfo, enabled: val === 'on' },
                },
              })
            }}
          >
            <option value="keep">Unchanged</option>
            <option value="on">Enable LFO</option>
            <option value="off">Disable LFO</option>
          </select>
        </label>

        <label className="studio-ctrl-field">
          <span>Visual Mode</span>
          <select
            className="studio-select"
            value={visualMode ?? 'keep'}
            onChange={(e) => {
              const val = e.target.value
              onUpdateClip({
                ...ctrlClip,
                override: {
                  ...ctrlClip.override,
                  visual:
                    val === 'keep'
                      ? undefined
                      : {
                          ...ctrlClip.override.visual,
                          renderMode: val as SynthVisualRenderMode,
                        },
                },
              })
            }}
          >
            <option value="keep">Unchanged</option>
            {SYNTH_RENDER_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  }

  return (
    <div
      ref={editorRef}
      className={`studio-clip-editor ${resizing ? 'resizing' : ''}`}
      style={customHeightPx !== null ? { height: `${customHeightPx}px` } : undefined}
    >
      <div
        className="studio-clip-editor-resizer"
        title="Drag to resize clip editor (double-click to auto-fit)"
        onPointerDown={(e) => {
          if (e.button !== 0 || !editorRef.current) {
            return
          }
          e.preventDefault()
          const shell = editorRef.current.closest('.studio-shell')
          const shellHeight =
            shell instanceof HTMLElement ? shell.clientHeight : window.innerHeight
          dragRef.current = {
            startY: e.clientY,
            startHeight: editorRef.current.offsetHeight,
            maxHeight: Math.max(200, Math.floor(shellHeight * 0.7)),
          }
          setResizing(true)
        }}
        onDoubleClick={() => setCustomHeightPx(null)}
      />
      <div className="studio-clip-editor-content">
        <div className="studio-clip-editor-head">
        <div className="studio-clip-editor-title">
          <span className="studio-badge">{clip.kind}</span>
          {readOnly && <span className="studio-badge studio-badge-warn">Read-only</span>}
          <input
            type="text"
            className="studio-input"
            disabled={readOnly}
            value={clip.name}
            onChange={(e) => safeUpdate({ ...clip, name: e.target.value })}
          />
          <label className="studio-inline-label">
            Length:
            <select
              className="studio-select"
              disabled={readOnly}
              value={clip.lengthMeasures}
              onChange={(e) =>
                safeUpdate({ ...clip, lengthMeasures: Number(e.target.value) })
              }
            >
              <option value={1}>1 bar</option>
              <option value={2}>2 bars</option>
              <option value={4}>4 bars</option>
            </select>
          </label>
        </div>
        <button type="button" className="btn btn-xs" onClick={onClose}>
          Close Editor
        </button>
      </div>

      <fieldset className="studio-rack-fieldset" disabled={readOnly}>
        {clip.kind === 'drum-grid' && renderDrumGrid(clip)}
        {clip.kind === 'arpeggiator' && renderArpGrid(clip)}
        {clip.kind === 'piano-roll' && renderPianoRoll(clip)}
        {clip.kind === 'controller' && renderControllerEditor(clip)}
      </fieldset>
      </div>
    </div>
  )
}
