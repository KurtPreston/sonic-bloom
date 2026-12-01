import {
  formatMidiNote,
  getNotesForVoice,
  type MidiAdapterState,
  type MidiDeviceRole,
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
  readonly drumsMuted: boolean
  readonly pianoMuted: boolean
  readonly onUnlockAudio: () => void
  readonly onToggleDrumsMute: () => void
  readonly onTogglePianoMute: () => void
  readonly onCalibrationChange: (offsetMs: number) => void
  readonly onConnectMidi: () => void
  readonly onSetDeviceRole: (deviceId: string, role: MidiDeviceRole) => void
  readonly onStartLearn: (voice: DrumVoice | null) => void
  readonly onResetMap: () => void
}

// Collapsible MIDI routing, pad mapping, audio mode, and latency calibration drawer for P1 testing
export function ControlDrawer({
  open,
  onClose,
  midiState,
  clockSnapshot,
  audioState,
  drumsMuted,
  pianoMuted,
  onUnlockAudio,
  onToggleDrumsMute,
  onTogglePianoMute,
  onCalibrationChange,
  onConnectMidi,
  onSetDeviceRole,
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
            checked={drumsMuted}
            onChange={onToggleDrumsMute}
          />
          <span>Mute software drums (use kit-local audio)</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={pianoMuted}
            onChange={onTogglePianoMute}
          />
          <span>Mute software piano (use keyboard-local audio)</span>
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

      {/* Web MIDI connection, per-device instrument routing, and pedal status */}
      <section className="drawer-section">
        <h3>Web MIDI Devices</h3>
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
        {midiState.devices.length === 0 ? (
          <p className="hint-note">
            No MIDI inputs detected. Connect a drum kit or MIDI keyboard and click
            Connect MIDI.
          </p>
        ) : (
          <div className="device-list">
            {midiState.devices.map((device) => (
              <div key={device.id} className="device-row">
                <div className="mapping-info">
                  <strong>{device.name}</strong>
                  <span className="mapping-notes">
                    {device.manufacturer || 'USB MIDI'}
                  </span>
                </div>
                <select
                  aria-label={`Role for ${device.name}`}
                  value={device.role}
                  onChange={(e) => {
                    onSetDeviceRole(device.id, e.target.value as MidiDeviceRole)
                  }}
                >
                  <option value="auto">Auto (Ch10=Drums)</option>
                  <option value="drums">Drums</option>
                  <option value="piano">Piano / Keys</option>
                  <option value="ignore">Ignore</option>
                </select>
              </div>
            ))}
          </div>
        )}
        {midiState.hiHatPedalCc4 !== null && (
          <p className="hint-note">
            Hi-hat pedal CC4: {midiState.hiHatPedalCc4} / 127
          </p>
        )}
        {midiState.sustainPedalDown && (
          <p className="hint-note">Piano sustain pedal (CC64): Down</p>
        )}

        <div className="raw-midi-box">
          <div className="raw-midi-title">
            Live MIDI Monitor ({midiState.rawMessageCount} msgs)
          </div>
          {midiState.rawLog.length === 0 ? (
            <div className="raw-midi-empty">
              No MIDI messages received yet. Strike a pad or key to verify
              signal.
            </div>
          ) : (
            <div className="raw-midi-list">
              {midiState.rawLog.map((entry) => (
                <div key={entry.id} className="raw-midi-row">
                  <span className="raw-midi-summary">{entry.summary}</span>
                  <span className="raw-midi-meta">
                    {entry.deviceName} · {entry.hex}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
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
