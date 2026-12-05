import {
  DEFAULT_AV_SYNTH_PRESETS,
  SYNTH_RENDER_MODES,
  SYNTH_WAVEFORMS,
  type AvSynthPatch,
} from '../../synth'
import type { SongInstrument, SongProject } from '../../song'

interface RackViewProps {
  readonly project: SongProject
  readonly readOnly: boolean
  readonly onChangeProject: (next: SongProject) => void
}

const INSTRUMENT_COLORS = ['#6366f1', '#22d3ee', '#34d399', '#f59e0b', '#ec4899', '#ff5a3c']

// Rack View: add, remove, and configure Synth and Drum instruments
export function RackView({ project, readOnly, onChangeProject }: RackViewProps) {
  const updateInstrument = (
    instrumentId: string,
    updater: (inst: SongInstrument) => SongInstrument,
  ) => {
    onChangeProject({
      ...project,
      instruments: project.instruments.map((inst) =>
        inst.id === instrumentId ? updater(inst) : inst,
      ),
    })
  }

  const updatePatch = (
    instrumentId: string,
    updater: (patch: AvSynthPatch) => AvSynthPatch,
  ) => {
    updateInstrument(instrumentId, (inst) => {
      const base = inst.patch ?? DEFAULT_AV_SYNTH_PRESETS[0]
      return { ...inst, patch: updater(base) }
    })
  }

  // Add a new Synth or Drum Kit instrument alongside a matching empty track
  const addInstrument = (kind: 'synth' | 'drums') => {
    const idx = project.instruments.length + 1
    const id = `inst-${kind}-${Date.now().toString(36)}`
    const color = INSTRUMENT_COLORS[idx % INSTRUMENT_COLORS.length]
    const nextInst: SongInstrument =
      kind === 'drums'
        ? {
            id,
            name: `Drum Kit ${idx}`,
            kind: 'drums',
            role: 'backing',
            muted: false,
            solo: false,
            color,
          }
        : {
            id,
            name: `Synth ${idx}`,
            kind: 'synth',
            role: 'backing',
            muted: false,
            solo: false,
            color,
            patch: DEFAULT_AV_SYNTH_PRESETS[idx % DEFAULT_AV_SYNTH_PRESETS.length],
          }

    onChangeProject({
      ...project,
      instruments: [...project.instruments, nextInst],
      tracks: [
        ...project.tracks,
        { instrumentId: id, sequencerClips: [], controllerClips: [] },
      ],
    })
  }

  const removeInstrument = (instrumentId: string) => {
    if (project.instruments.length <= 1) {
      return
    }
    onChangeProject({
      ...project,
      instruments: project.instruments.filter((inst) => inst.id !== instrumentId),
      tracks: project.tracks.filter((track) => track.instrumentId !== instrumentId),
    })
  }

  return (
    <div className="studio-rack">
      <div className="studio-rack-header">
        <div>
          <h3>Instrument Rack</h3>
          <p className="studio-muted">
            Configure synths and drum kits. Mark a drum kit as <strong>Player</strong> to generate playable Traversal obstacles.
          </p>
        </div>
        <div className="studio-rack-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={readOnly}
            onClick={() => addInstrument('synth')}
          >
            + Add Synth
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly}
            onClick={() => addInstrument('drums')}
          >
            + Add Drum Kit
          </button>
        </div>
      </div>

      <fieldset className="studio-rack-fieldset" disabled={readOnly}>
      <div className="studio-rack-grid">
        {project.instruments.map((inst) => {
          const patch = inst.patch ?? DEFAULT_AV_SYNTH_PRESETS[0]
          return (
            <div
              key={inst.id}
              className="studio-rack-card"
              style={{ borderTopColor: inst.color }}
            >
              <div className="studio-rack-card-head">
                <input
                  type="text"
                  className="studio-input studio-name-input"
                  value={inst.name}
                  onChange={(e) =>
                    updateInstrument(inst.id, (cur) => ({
                      ...cur,
                      name: e.target.value,
                    }))
                  }
                />
                <span className="studio-badge">{inst.kind.toUpperCase()}</span>
                <button
                  type="button"
                  className={`btn btn-xs ${inst.muted ? 'btn-active' : ''}`}
                  onClick={() =>
                    updateInstrument(inst.id, (cur) => ({
                      ...cur,
                      muted: !cur.muted,
                    }))
                  }
                >
                  M
                </button>
                <button
                  type="button"
                  className={`btn btn-xs ${inst.solo ? 'btn-active' : ''}`}
                  onClick={() =>
                    updateInstrument(inst.id, (cur) => ({
                      ...cur,
                      solo: !cur.solo,
                    }))
                  }
                >
                  S
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  title="Remove instrument"
                  onClick={() => removeInstrument(inst.id)}
                >
                  ×
                </button>
              </div>

              <div className="studio-rack-row">
                <label>Role</label>
                <select
                  className="studio-select"
                  value={inst.role}
                  onChange={(e) =>
                    updateInstrument(inst.id, (cur) => ({
                      ...cur,
                      role: e.target.value === 'player' ? 'player' : 'backing',
                    }))
                  }
                >
                  <option value="player">Player (Playable Obstacles)</option>
                  <option value="backing">Backing (Auto-Played)</option>
                </select>
              </div>

              {inst.kind === 'synth' && (
                <div className="studio-rack-synth-controls">
                  <div className="studio-rack-row">
                    <label>Preset</label>
                    <select
                      className="studio-select"
                      value={patch.id}
                      onChange={(e) => {
                        const found = DEFAULT_AV_SYNTH_PRESETS.find(
                          (p) => p.id === e.target.value,
                        )
                        if (found) {
                          updateInstrument(inst.id, (cur) => ({
                            ...cur,
                            patch: found,
                          }))
                        }
                      }}
                    >
                      {DEFAULT_AV_SYNTH_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="studio-rack-row">
                    <label>Waveform</label>
                    <select
                      className="studio-select"
                      value={patch.osc.waveform}
                      onChange={(e) =>
                        updatePatch(inst.id, (cur) => ({
                          ...cur,
                          osc: {
                            ...cur.osc,
                            waveform: e.target.value as AvSynthPatch['osc']['waveform'],
                          },
                        }))
                      }
                    >
                      {SYNTH_WAVEFORMS.map((wf) => (
                        <option key={wf} value={wf}>
                          {wf}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="studio-rack-row">
                    <label>Cutoff ({Math.round(patch.filter.cutoffHz)} Hz)</label>
                    <input
                      type="range"
                      min={180}
                      max={10000}
                      step={20}
                      value={patch.filter.cutoffHz}
                      onChange={(e) =>
                        updatePatch(inst.id, (cur) => ({
                          ...cur,
                          filter: { ...cur.filter, cutoffHz: Number(e.target.value) },
                        }))
                      }
                    />
                  </div>

                  <div className="studio-rack-row">
                    <label>Resonance ({patch.filter.resonance.toFixed(1)})</label>
                    <input
                      type="range"
                      min={0.5}
                      max={14}
                      step={0.1}
                      value={patch.filter.resonance}
                      onChange={(e) =>
                        updatePatch(inst.id, (cur) => ({
                          ...cur,
                          filter: { ...cur.filter, resonance: Number(e.target.value) },
                        }))
                      }
                    />
                  </div>

                  <div className="studio-rack-row">
                    <label>
                      <input
                        type="checkbox"
                        checked={patch.lfo.enabled}
                        onChange={(e) =>
                          updatePatch(inst.id, (cur) => ({
                            ...cur,
                            lfo: { ...cur.lfo, enabled: e.target.checked },
                          }))
                        }
                      />{' '}
                      LFO Depth ({Math.round(patch.lfo.depth * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={patch.lfo.depth}
                      onChange={(e) =>
                        updatePatch(inst.id, (cur) => ({
                          ...cur,
                          lfo: { ...cur.lfo, depth: Number(e.target.value) },
                        }))
                      }
                    />
                  </div>

                  <div className="studio-rack-row">
                    <label>Visual</label>
                    <select
                      className="studio-select"
                      value={patch.visual.renderMode}
                      onChange={(e) =>
                        updatePatch(inst.id, (cur) => ({
                          ...cur,
                          visual: {
                            ...cur.visual,
                            renderMode: e.target
                              .value as AvSynthPatch['visual']['renderMode'],
                          },
                        }))
                      }
                    >
                      {SYNTH_RENDER_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      </fieldset>
    </div>
  )
}
