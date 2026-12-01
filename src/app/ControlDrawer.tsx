import {
  formatMidiNote,
  getNotesForVoice,
  type MidiAdapterState,
} from '../input'
import {
  DRUM_VOICES,
  type ClockSnapshot,
  type DrumVoice,
} from '../music-core'

export interface ControlDrawerProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly midiState: MidiAdapterState
  readonly clockSnapshot: ClockSnapshot
  readonly audioState: AudioContextState | 'uninitialized'
  readonly audioMuted: boolean
  readonly onUnlockAudio: () => void
  readonly onToggleMute: () => void
  readonly onCalibrationChange: (offsetMs: number) => void
  readonly onConnectMidi: () => void
  readonly onSelectMidiDevice: (deviceId: string) => void
  readonly onStartLearn: (voice: DrumVoice | null) => void
  readonly onResetMap: () => void
}

// Collapsible MIDI mapping, audio mode, and latency calibration drawer for P1 testing
export function ControlDrawer({
  open,
  onClose,
  midiState,
  clockSnapshot,
  audioState,
  audioMuted,
  onUnlockAudio,
  onToggleMute,
  onCalibrationChange,
  onConnectMidi,
  onSelectMidiDevice,
  onStartLearn,
  onResetMap,
}: ControlDrawerProps) {
  if (!open) {
    return null
  }

  const baseMs = (clockSnapshot.baseLatencySec * 1000).toFixed(1)
  const outputMs = (clockSnapshot.outputLatencySec * 1000).toFixed(1)

  return (
    <aside className="drawer" aria-label="Instrument and calibration controls">
      <div className="drawer-header">
        <h2>Instrument Setup</h2>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>

      {/* Audio clock, mute toggle for kit-local audio, and calibration offset */}
      <section className="drawer-section">
        <h3>Audio &amp; Latency</h3>
        <div className="row">
          <span>Engine: {audioState}</span>
          {audioState !== 'running' && (
            <button type="button" className="btn-primary" onClick={onUnlockAudio}>
              Enable Audio
            </button>
          )}
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={audioMuted}
            onChange={onToggleMute}
          />
          <span>Mute software drums (use kit-local audio)</span>
        </label>
        <div className="metric-grid">
          <div>
            <span className="metric-label">Base latency</span>
            <strong>{baseMs} ms</strong>
          </div>
          <div>
            <span className="metric-label">Output latency</span>
            <strong>{outputMs} ms</strong>
          </div>
        </div>
        <label className="slider-row">
          <span>
            Calibration offset: <strong>{clockSnapshot.calibrationOffsetMs} ms</strong>
          </span>
          <input
            type="range"
            min={-100}
            max={100}
            step={1}
            value={clockSnapshot.calibrationOffsetMs}
            onChange={(e) => {
              onCalibrationChange(Number(e.target.value))
            }}
          />
        </label>
      </section>

      {/* Web MIDI connection, device filter, and hi-hat pedal CC4 status */}
      <section className="drawer-section">
        <h3>Web MIDI</h3>
        <div className="row">
          <span className="status-text">Status: {midiState.status}</span>
          <button
            type="button"
            className="btn-primary"
            disabled={midiState.status === 'unsupported'}
            onClick={onConnectMidi}
          >
            {midiState.status === 'ready' ? 'Refresh MIDI' : 'Connect MIDI'}
          </button>
        </div>
        {midiState.errorMessage && (
          <p className="error-note">{midiState.errorMessage}</p>
        )}
        <label className="select-row">
          <span>Input device</span>
          <select
            value={midiState.selectedDeviceId}
            onChange={(e) => {
              onSelectMidiDevice(e.target.value)
            }}
          >
            <option value="all">
              All MIDI inputs ({midiState.devices.length})
            </option>
            {midiState.devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
        </label>
        {midiState.hiHatPedalCc4 !== null && (
          <p className="hint-note">
            Hi-hat pedal CC4 detected: {midiState.hiHatPedalCc4} / 127
          </p>
        )}
      </section>

      {/* MIDI Learn and pad note mapping table */}
      <section className="drawer-section">
        <div className="row">
          <h3>Pad Mapping</h3>
          <button type="button" className="btn-ghost" onClick={onResetMap}>
            Reset GM
          </button>
        </div>
        {midiState.learnTarget && (
          <p className="learn-banner">
            Strike a pad to assign it to <strong>{midiState.learnTarget}</strong>...
          </p>
        )}
        <div className="mapping-list">
          {DRUM_VOICES.map((info) => {
            const notes = getNotesForVoice(midiState.noteMap, info.voice)
            const learning = midiState.learnTarget === info.voice
            return (
              <div key={info.voice} className="mapping-row">
                <span
                  className="voice-dot"
                  style={{ backgroundColor: info.color }}
                />
                <div className="mapping-info">
                  <strong>{info.label}</strong>
                  <span className="mapping-notes">
                    {notes.length > 0
                      ? notes.map(formatMidiNote).join(', ')
                      : 'Unmapped'}
                  </span>
                </div>
                <button
                  type="button"
                  className={learning ? 'btn-active' : 'btn-ghost'}
                  onClick={() => {
                    onStartLearn(learning ? null : info.voice)
                  }}
                >
                  {learning ? 'Cancel' : 'Learn'}
                </button>
              </div>
            )
          })}
        </div>
      </section>
    </aside>
  )
}
