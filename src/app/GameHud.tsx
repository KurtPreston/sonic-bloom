import type { GameSessionSnapshot, TraversalCameraPreset } from '../game'
import {
  TRAVERSAL_SONGS,
  computeAccuracyPercent,
  type ConsequencePolicyId,
  type DifficultyMode,
  type TimingPresetId,
} from '../music-core'
import { Badge, Button, SegmentedControl, Select, Slider, ToggleButton, type BadgeTone } from '../ui'
import { SongProgressTrack } from './SongProgressTrack'

export interface GameHudProps {
  readonly snapshot: GameSessionSnapshot
  readonly cameraPreset: TraversalCameraPreset
  readonly onCameraPresetChange: (preset: TraversalCameraPreset) => void
  readonly cameraPerspective: number
  readonly onCameraPerspectiveChange: (perspective: number) => void
  readonly onPlayOrRestart: () => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onBpmChange: (bpm: number) => void
  readonly onSongChange: (songId: string) => void
  readonly onSelectSection: (sectionIndex: number) => void
  readonly onTimingChange: (preset: TimingPresetId) => void
  readonly onPolicyChange: (policy: ConsequencePolicyId) => void
  readonly onDifficultyChange: (difficulty: DifficultyMode) => void
  readonly onToggleCues: () => void
  readonly onToggleChords: () => void
  readonly onToggleClick: () => void
}

// Floating gameplay HUD with song progress bar, Pass/Retry status, and live tuning controls
export function GameHud({
  snapshot,
  cameraPreset,
  onCameraPresetChange,
  cameraPerspective,
  onCameraPerspectiveChange,
  onPlayOrRestart,
  onPause,
  onResume,
  onStop,
  onBpmChange,
  onSongChange,
  onSelectSection,
  onTimingChange,
  onPolicyChange,
  onDifficultyChange,
  onToggleCues,
  onToggleChords,
  onToggleClick,
}: GameHudProps) {
  if (
    snapshot.mode === 'jam' ||
    snapshot.mode === 'dash' ||
    snapshot.mode === 'synth' ||
    snapshot.mode === 'studio' ||
    snapshot.mode === 'practice'
  ) {
    return null
  }

  const accuracy = computeAccuracyPercent(snapshot.stats)
  const energyPct = Math.round(snapshot.stats.energy * 100)
  const { progress, position } = snapshot
  const sectionSpan = Math.max(1, progress.sectionEndBeat - progress.sectionStartBeat)
  const activeFillPct =
    snapshot.running && !position.inCountIn
      ? Math.max(
          0,
          Math.min(
            100,
            ((position.rawBeat - progress.sectionStartBeat) / sectionSpan) * 100,
          ),
        )
      : 0

  // Encouraging cues only while chunking or slowed tempo is active
  const chunkLabel = snapshot.chunk
    ? `Bar ${snapshot.chunk.chunkIndex + 1} of ${snapshot.chunk.totalChunks}`
    : null
  const tempoLabel =
    snapshot.tempoScale < 1
      ? `${Math.round(snapshot.tempoScale * 100)}% · ${Math.round(snapshot.recommendedBpm)} BPM`
      : null

  const statusTone: BadgeTone = progress.songCompleted
    ? 'success'
    : progress.isolation
      ? 'info'
      : progress.attemptNumber > 1
        ? 'warn'
        : 'info'

  const statusLabel = progress.songCompleted
    ? 'SONG COMPLETE · FULL BLOOM'
    : progress.isolation
      ? `FOCUS: ${progress.isolation.label} (${progress.isolation.stepIndex + 1}/${progress.isolation.totalSteps}) · ${progress.sectionMeasures}b`
      : progress.attemptNumber > 1
        ? `RETRYING · Attempt ${progress.attemptNumber} (${progress.sectionMeasures}b)`
        : `SECTION ${progress.sectionIndex + 1}/${progress.totalSections} · ${progress.sectionTitle} (${progress.sectionMeasures}b)`

  return (
    <>
      <section className="game-hud" aria-label="Gameplay controls and metrics">
        {/* Compact docked toolbar: transport, tuning, toggles, and live stats in one row */}
        <div className="game-hud-toolbar">
          <div className="hud-controls">
            <Button
              variant="primary"
              size="sm"
              title={snapshot.running || snapshot.paused ? 'Restart run' : 'Start run (Enter)'}
              onClick={onPlayOrRestart}
            >
              {snapshot.running || snapshot.paused ? 'Restart' : 'Start Run'}
            </Button>
            {snapshot.running && (
              <Button
                variant="ghost"
                size="sm"
                title="Pause (Esc)"
                onClick={onPause}
              >
                Pause
              </Button>
            )}
            {snapshot.paused && (
              <Button variant="primary" size="sm" onClick={onResume}>
                Resume
              </Button>
            )}
            {(snapshot.running || snapshot.paused) && (
              <Button variant="ghost" size="sm" onClick={onStop}>
                Stop
              </Button>
            )}
          </div>

          <div className="hud-tuning-inline">
            <label className="hud-field">
              <span>BPM {snapshot.bpm}</span>
              <Slider
                min={60}
                max={120}
                step={2}
                value={snapshot.bpm}
                onChange={(e) => {
                  onBpmChange(Number(e.target.value))
                }}
              />
            </label>

            {snapshot.mode === 'traversal' && (
              <label className="hud-field">
                <Select
                  size="sm"
                  aria-label="Song"
                  value={snapshot.songId}
                  onChange={(e) => {
                    onSongChange(e.target.value)
                  }}
                >
                  {TRAVERSAL_SONGS.map((song) => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                    </option>
                  ))}
                </Select>
              </label>
            )}

            <label className="hud-field">
              <Select
                size="sm"
                aria-label="Timing window"
                value={snapshot.timingPreset}
                onChange={(e) => {
                  onTimingChange(e.target.value as TimingPresetId)
                }}
              >
                <option value="generous">Generous (145ms)</option>
                <option value="standard">Standard (105ms)</option>
                <option value="tight">Tight (75ms)</option>
              </Select>
            </label>

            <div className="hud-field">
              <SegmentedControl<DifficultyMode>
                size="sm"
                ariaLabel="Difficulty mode"
                value={snapshot.difficulty}
                onChange={onDifficultyChange}
                options={[
                  { value: 'learn', label: 'Learn' },
                  { value: 'hardcore', label: 'Hardcore' },
                ]}
              />
            </div>

            <label className="hud-field">
              <Select
                size="sm"
                aria-label="Consequence policy"
                value={snapshot.policy}
                onChange={(e) => {
                  onPolicyChange(e.target.value as ConsequencePolicyId)
                }}
              >
                <option value="flow">Flow (No Fail)</option>
                <option value="energy">Energy (Recover)</option>
                <option value="challenge">Challenge (Fail/Retry)</option>
              </Select>
            </label>

            <div className="hud-toggles">
              <ToggleButton
                size="sm"
                active={snapshot.showSpatialCues}
                onClick={onToggleCues}
              >
                Cues
              </ToggleButton>
              <ToggleButton
                size="sm"
                active={snapshot.chordsEnabled}
                onClick={onToggleChords}
              >
                Chords
              </ToggleButton>
              <ToggleButton
                size="sm"
                active={snapshot.clickEnabled}
                onClick={onToggleClick}
              >
                Click
              </ToggleButton>
              {snapshot.mode === 'traversal' && (
                <>
                  <select
                    aria-label="Camera angle"
                    className="hud-camera-select"
                    value={cameraPreset}
                    onChange={(e) => {
                      onCameraPresetChange(e.target.value as TraversalCameraPreset)
                    }}
                  >
                    <option value="side">Cam: Side</option>
                    <option value="angled">Cam: 3/4</option>
                    <option value="overhead">Cam: Overhead</option>
                  </select>
                  <label
                    className="hud-field"
                    title="0% = orthographic (isometric), 100% = full natural perspective"
                  >
                    <span className="hud-persp-label">
                      Persp {Math.round(cameraPerspective * 100)}%
                    </span>
                    <Slider
                      aria-label="Camera perspective"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(cameraPerspective * 100)}
                      onChange={(e) => {
                        onCameraPerspectiveChange(Number(e.target.value) / 100)
                      }}
                    />
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="hud-stats">
            <span>
              Score <strong>{snapshot.stats.score}</strong>
            </span>
            <span>
              Streak <strong>{snapshot.stats.streak}</strong>
            </span>
            <span>
              Acc <strong>{accuracy}%</strong>
            </span>
            <span className="energy-wrap">
              Energy
              <span className="energy-bar">
                <span
                  className="energy-fill"
                  style={{ width: `${energyPct}%` }}
                />
              </span>
            </span>
          </div>
        </div>

        {/* Segmented song progress strip docked above the canvas */}
        <div className="song-progress-row">
          <SongProgressTrack
            progress={progress}
            activeFillPct={activeFillPct}
            onSelectSection={onSelectSection}
          />
          <Badge tone={statusTone} size="md">
            {statusLabel}
          </Badge>
          {chunkLabel && (
            <Badge tone="info" size="md">
              {chunkLabel}
            </Badge>
          )}
          {tempoLabel && (
            <Badge tone="accent" size="md">
              {tempoLabel}
            </Badge>
          )}
        </div>
      </section>

      {/* Pause overlay when window loses focus or player pauses */}
      {snapshot.paused && !snapshot.stats.failed && (
        <div className="pause-overlay" role="dialog" aria-label="Game paused">
          <h2>Paused</h2>
          <p>Press Enter, Esc, or click Resume when you&apos;re ready.</p>
          <div className="hud-controls">
            <Button variant="primary" onClick={onResume}>
              Resume
            </Button>
            <Button variant="ghost" onClick={onPlayOrRestart}>
              Restart
            </Button>
          </div>
        </div>
      )}

      {/* Instant retry overlay when Challenge mode energy depletes */}
      {snapshot.stats.failed && (
        <div className="fail-overlay" role="alert">
          <h2>World Dormant</h2>
          <p>
            Score {snapshot.stats.score} · Best Streak {snapshot.stats.bestStreak}{' '}
            · Accuracy {accuracy}%
          </p>
          <Button variant="primary" onClick={onPlayOrRestart}>
            Quick Retry
          </Button>
        </div>
      )}
    </>
  )
}
