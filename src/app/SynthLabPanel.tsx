import { useState } from 'react'
import {
  DEFAULT_AV_SYNTH_PRESETS,
  LFO_AUDIO_TARGETS,
  LFO_SYNC_DIVISIONS,
  LFO_VISUAL_TARGETS,
  SYNTH_FILTER_TYPES,
  SYNTH_RENDER_MODES,
  SYNTH_WAVEFORMS,
  deleteCustomPreset,
  loadCustomPresets,
  resolveLfoVisualTarget,
  saveCustomPreset,
  type AvSynthPatch,
  type LfoAudioTarget,
  type LfoSyncDivision,
  type LfoVisualTarget,
  type SynthFilterType,
  type SynthVisualRenderMode,
  type SynthWaveform,
} from '../synth'

export interface SynthLabPanelProps {
  readonly patch: AvSynthPatch
  readonly bpm: number
  readonly onChangePatch: (next: AvSynthPatch) => void
  readonly onChangeBpm: (bpm: number) => void
}

// Floating interactive Synth Rack for real-time audio/visual synth tweaking and preset management
export function SynthLabPanel({
  patch,
  bpm,
  onChangePatch,
  onChangeBpm,
}: SynthLabPanelProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [customPresets, setCustomPresets] = useState<AvSynthPatch[]>(() =>
    loadCustomPresets(),
  )
  const [saveName, setSaveName] = useState('')

  const allPresets = [...DEFAULT_AV_SYNTH_PRESETS, ...customPresets]
  const isCustomSelected = customPresets.some((p) => p.id === patch.id)
  const resolvedVisualTarget = resolveLfoVisualTarget(patch.lfo)

  const handleSavePreset = () => {
    const trimmed = saveName.trim() || `${patch.name} Copy`
    const slug = trimmed
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
    const saved: AvSynthPatch = {
      ...patch,
      id: `custom-${slug || Date.now()}`,
      name: trimmed,
    }
    const nextList = saveCustomPreset(saved)
    setCustomPresets(nextList)
    setSaveName('')
    onChangePatch(saved)
  }

  const handleDeleteSelected = () => {
    if (!isCustomSelected) {
      return
    }
    const nextList = deleteCustomPreset(patch.id)
    setCustomPresets(nextList)
    onChangePatch(DEFAULT_AV_SYNTH_PRESETS[0])
  }

  if (collapsed) {
    return (
      <aside className="synth-rack synth-rack-collapsed" aria-label="Synth Lab controls">
        <button
          type="button"
          className="pill pill-ok"
          onClick={() => {
            setCollapsed(false)
          }}
        >
          Synth Rack · {patch.name}
        </button>
      </aside>
    )
  }

  return (
    <aside className="synth-rack" aria-label="Synth Lab controls">
      <div className="synth-rack-header">
        <div>
          <strong className="synth-rack-title">AV Synth Lab</strong>
          <div className="synth-rack-hint">
            Keys: A–K · Z/X octave · Space sustain · MIDI ready
          </div>
        </div>
        <button
          type="button"
          className="pill"
          onClick={() => {
            setCollapsed(true)
          }}
        >
          Hide
        </button>
      </div>

      {/* Preset selector and quick custom preset save */}
      <section className="synth-section">
        <div className="synth-row">
          <label className="synth-label" htmlFor="synth-preset-select">
            Preset
          </label>
          <select
            id="synth-preset-select"
            className="synth-select"
            value={allPresets.some((p) => p.id === patch.id) ? patch.id : ''}
            onChange={(event) => {
              const found = allPresets.find((p) => p.id === event.target.value)
              if (found) {
                onChangePatch(found)
              }
            }}
          >
            {allPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </div>

        <div className="synth-save-row">
          <input
            type="text"
            className="synth-input"
            placeholder="Save custom preset name..."
            value={saveName}
            onChange={(event) => {
              setSaveName(event.target.value)
            }}
          />
          <button type="button" className="pill" onClick={handleSavePreset}>
            Save
          </button>
          {isCustomSelected && (
            <button type="button" className="pill" onClick={handleDeleteSelected}>
              Del
            </button>
          )}
        </div>
      </section>

      {/* Oscillator: waveform shapes both timbre and visual geometry */}
      <section className="synth-section">
        <h3 className="synth-section-title">Oscillator</h3>
        <div className="synth-pill-group">
          {SYNTH_WAVEFORMS.map((wf: SynthWaveform) => (
            <button
              key={wf}
              type="button"
              className={patch.osc.waveform === wf ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                onChangePatch({
                  ...patch,
                  osc: { ...patch.osc, waveform: wf },
                })
              }}
            >
              {wf}
            </button>
          ))}
        </div>

        <SynthSlider
          label="Octave"
          valueLabel={`${patch.osc.octaveOffset >= 0 ? '+' : ''}${patch.osc.octaveOffset}`}
          min={-2}
          max={2}
          step={1}
          value={patch.osc.octaveOffset}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              osc: { ...patch.osc, octaveOffset: val },
            })
          }}
        />
        <SynthSlider
          label="Unison"
          valueLabel={`${patch.osc.unisonVoices}x`}
          min={1}
          max={3}
          step={1}
          value={patch.osc.unisonVoices}
          onChange={(val) => {
            const unisonVoices: 1 | 2 | 3 = val === 1 ? 1 : val === 2 ? 2 : 3
            onChangePatch({
              ...patch,
              osc: { ...patch.osc, unisonVoices },
            })
          }}
        />
        <SynthSlider
          label="Detune"
          valueLabel={`${Math.round(patch.osc.detuneCents)}¢`}
          min={0}
          max={50}
          step={1}
          value={patch.osc.detuneCents}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              osc: { ...patch.osc, detuneCents: val },
            })
          }}
        />
        <SynthSlider
          label="Sub Osc"
          valueLabel={`${Math.round(patch.osc.subLevel * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={patch.osc.subLevel}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              osc: { ...patch.osc, subLevel: val },
            })
          }}
        />
      </section>

      {/* Filter: cutoff drives brightness/glow, resonance drives edge sharpness */}
      <section className="synth-section">
        <h3 className="synth-section-title">Filter</h3>
        <div className="synth-pill-group">
          {SYNTH_FILTER_TYPES.map((ft: SynthFilterType) => (
            <button
              key={ft}
              type="button"
              className={patch.filter.type === ft ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                onChangePatch({
                  ...patch,
                  filter: { ...patch.filter, type: ft },
                })
              }}
            >
              {ft}
            </button>
          ))}
        </div>
        <SynthSlider
          label="Cutoff"
          valueLabel={`${Math.round(patch.filter.cutoffHz)} Hz`}
          min={120}
          max={12000}
          step={20}
          value={patch.filter.cutoffHz}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              filter: { ...patch.filter, cutoffHz: val },
            })
          }}
        />
        <SynthSlider
          label="Resonance"
          valueLabel={patch.filter.resonance.toFixed(1)}
          min={0.5}
          max={18}
          step={0.2}
          value={patch.filter.resonance}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              filter: { ...patch.filter, resonance: val },
            })
          }}
        />
        <SynthSlider
          label="Env Amt"
          valueLabel={`${Math.round(patch.filter.envAmountHz)} Hz`}
          min={-4000}
          max={6000}
          step={50}
          value={patch.filter.envAmountHz}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              filter: { ...patch.filter, envAmountHz: val },
            })
          }}
        />
      </section>

      {/* ADSR Envelope */}
      <section className="synth-section">
        <h3 className="synth-section-title">Envelope (ADSR)</h3>
        <SynthSlider
          label="Attack"
          valueLabel={`${Math.round(patch.env.attackSec * 1000)} ms`}
          min={0.005}
          max={1.5}
          step={0.005}
          value={patch.env.attackSec}
          onChange={(val) => {
            onChangePatch({ ...patch, env: { ...patch.env, attackSec: val } })
          }}
        />
        <SynthSlider
          label="Decay"
          valueLabel={`${Math.round(patch.env.decaySec * 1000)} ms`}
          min={0.02}
          max={2.0}
          step={0.01}
          value={patch.env.decaySec}
          onChange={(val) => {
            onChangePatch({ ...patch, env: { ...patch.env, decaySec: val } })
          }}
        />
        <SynthSlider
          label="Sustain"
          valueLabel={`${Math.round(patch.env.sustain * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={patch.env.sustain}
          onChange={(val) => {
            onChangePatch({ ...patch, env: { ...patch.env, sustain: val } })
          }}
        />
        <SynthSlider
          label="Release"
          valueLabel={`${Math.round(patch.env.releaseSec * 1000)} ms`}
          min={0.03}
          max={3.0}
          step={0.02}
          value={patch.env.releaseSec}
          onChange={(val) => {
            onChangePatch({ ...patch, env: { ...patch.env, releaseSec: val } })
          }}
        />
      </section>

      {/* LFO: phase-locked audio + visual modulation */}
      <section className="synth-section">
        <div className="synth-section-head">
          <h3 className="synth-section-title">LFO (Audio + Visual)</h3>
          <button
            type="button"
            className={patch.lfo.enabled ? 'pill pill-ok' : 'pill'}
            onClick={() => {
              onChangePatch({
                ...patch,
                lfo: { ...patch.lfo, enabled: !patch.lfo.enabled },
              })
            }}
          >
            {patch.lfo.enabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="synth-pill-group">
          {SYNTH_WAVEFORMS.map((wf: SynthWaveform) => (
            <button
              key={wf}
              type="button"
              className={patch.lfo.waveform === wf ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                onChangePatch({
                  ...patch,
                  lfo: { ...patch.lfo, waveform: wf },
                })
              }}
            >
              {wf}
            </button>
          ))}
        </div>

        <div className="synth-row">
          <span className="synth-label">Rate Mode</span>
          <div className="synth-pill-group">
            {(['sync', 'hz'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={patch.lfo.rateMode === mode ? 'pill pill-ok' : 'pill'}
                onClick={() => {
                  onChangePatch({
                    ...patch,
                    lfo: { ...patch.lfo, rateMode: mode },
                  })
                }}
              >
                {mode === 'sync' ? 'Beat Sync' : 'Free Hz'}
              </button>
            ))}
          </div>
        </div>

        {patch.lfo.rateMode === 'sync' ? (
          <>
            <div className="synth-pill-group">
              {LFO_SYNC_DIVISIONS.map((div: LfoSyncDivision) => (
                <button
                  key={div}
                  type="button"
                  className={
                    patch.lfo.syncDivision === div ? 'pill pill-ok' : 'pill'
                  }
                  onClick={() => {
                    onChangePatch({
                      ...patch,
                      lfo: { ...patch.lfo, syncDivision: div },
                    })
                  }}
                >
                  {div}
                </button>
              ))}
            </div>
            <SynthSlider
              label="Sync BPM"
              valueLabel={`${Math.round(bpm)}`}
              min={50}
              max={160}
              step={1}
              value={bpm}
              onChange={onChangeBpm}
            />
          </>
        ) : (
          <SynthSlider
            label="Rate"
            valueLabel={`${patch.lfo.rateHz.toFixed(1)} Hz`}
            min={0.1}
            max={12}
            step={0.1}
            value={patch.lfo.rateHz}
            onChange={(val) => {
              onChangePatch({ ...patch, lfo: { ...patch.lfo, rateHz: val } })
            }}
          />
        )}

        <SynthSlider
          label="Depth"
          valueLabel={`${Math.round(patch.lfo.depth * 100)}%`}
          min={0}
          max={1}
          step={0.02}
          value={patch.lfo.depth}
          onChange={(val) => {
            onChangePatch({ ...patch, lfo: { ...patch.lfo, depth: val } })
          }}
        />

        <div className="synth-row">
          <label className="synth-label" htmlFor="lfo-audio-target">
            Audio Target
          </label>
          <select
            id="lfo-audio-target"
            className="synth-select"
            value={patch.lfo.audioTarget}
            onChange={(event) => {
              onChangePatch({
                ...patch,
                lfo: {
                  ...patch.lfo,
                  audioTarget: event.target.value as LfoAudioTarget,
                },
              })
            }}
          >
            {LFO_AUDIO_TARGETS.map((target) => (
              <option key={target} value={target}>
                {target}
              </option>
            ))}
          </select>
        </div>

        <div className="synth-row">
          <label className="synth-label" htmlFor="lfo-visual-target">
            Visual Target
          </label>
          <select
            id="lfo-visual-target"
            className="synth-select"
            value={patch.lfo.visualTarget}
            onChange={(event) => {
              onChangePatch({
                ...patch,
                lfo: {
                  ...patch.lfo,
                  visualTarget: event.target.value as LfoVisualTarget,
                },
              })
            }}
          >
            {LFO_VISUAL_TARGETS.map((target) => (
              <option key={target} value={target}>
                {target === 'auto' ? `auto (${resolvedVisualTarget})` : target}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Visual presentation */}
      <section className="synth-section">
        <h3 className="synth-section-title">Visual Representation</h3>
        <div className="synth-pill-group">
          {SYNTH_RENDER_MODES.map((mode: SynthVisualRenderMode) => (
            <button
              key={mode}
              type="button"
              className={patch.visual.renderMode === mode ? 'pill pill-ok' : 'pill'}
              onClick={() => {
                onChangePatch({
                  ...patch,
                  visual: { ...patch.visual, renderMode: mode },
                })
              }}
            >
              {mode}
            </button>
          ))}
        </div>

        <SynthSlider
          label="Hue"
          valueLabel={`${Math.round(patch.visual.hueBase)}°`}
          min={0}
          max={359}
          step={1}
          value={patch.visual.hueBase}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              visual: { ...patch.visual, hueBase: val },
            })
          }}
        />
        <SynthSlider
          label="Pitch Spread"
          valueLabel={`${Math.round(patch.visual.hueSpread)}°`}
          min={0}
          max={180}
          step={2}
          value={patch.visual.hueSpread}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              visual: { ...patch.visual, hueSpread: val },
            })
          }}
        />
        <SynthSlider
          label="Scale"
          valueLabel={`${patch.visual.scale.toFixed(2)}x`}
          min={0.5}
          max={2.0}
          step={0.05}
          value={patch.visual.scale}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              visual: { ...patch.visual, scale: val },
            })
          }}
        />
        <SynthSlider
          label="Trails"
          valueLabel={`${Math.round(patch.visual.trailLength * 100)}%`}
          min={0}
          max={1}
          step={0.05}
          value={patch.visual.trailLength}
          onChange={(val) => {
            onChangePatch({
              ...patch,
              visual: { ...patch.visual, trailLength: val },
            })
          }}
        />
      </section>
    </aside>
  )
}

function SynthSlider({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  readonly label: string
  readonly valueLabel: string
  readonly min: number
  readonly max: number
  readonly step: number
  readonly value: number
  readonly onChange: (value: number) => void
}) {
  return (
    <label className="synth-slider-row">
      <span className="synth-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => {
          onChange(Number(event.target.value))
        }}
      />
      <span className="synth-value">{valueLabel}</span>
    </label>
  )
}
