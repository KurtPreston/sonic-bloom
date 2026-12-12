import type {
  DashFlubKind,
  DashRoleAssignment,
  DashRoleController,
  DashSnapshot,
  TraversalCameraPreset,
} from '../game'
import type { DifficultyMode } from '../music-core'
import type { DashEligibleSong } from '../song'
import { Badge, Button, SegmentedControl, Select, Slider, type BadgeTone } from '../ui'

export interface DashHudProps {
  readonly snapshot: DashSnapshot
  readonly songs: readonly DashEligibleSong[]
  readonly cameraPreset: TraversalCameraPreset
  readonly onCameraPresetChange: (preset: TraversalCameraPreset) => void
  readonly cameraPerspective: number
  readonly onCameraPerspectiveChange: (perspective: number) => void
  readonly onPlayOrRestart: () => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
  readonly onSongChange: (songId: string) => void
  readonly onRolesChange: (roles: Partial<DashRoleAssignment>) => void
  readonly onDifficultyChange: (difficulty: DifficultyMode) => void
  readonly onBpmChange: (bpm: number) => void
}

// Human-readable feedback label for the most recent Dash flub or recovery event
function formatFlubKind(flub: DashFlubKind): string {
  if (flub === 'crash-block') {
    return 'SPRINGBOARD TOO HIGH · CRASH'
  } else if (flub === 'missed-jump') {
    return 'SPRINGBOARD TOO LOW · MISSED JUMP'
  } else if (flub === 'missed-outline') {
    return 'MISSED SPRINGBOARD'
  } else if (flub === 'wall-bonk') {
    return 'MISSED WALL KICK'
  } else if (flub === 'nasty-bonk') {
    return 'MISSED NASTY SMASH'
  } else if (flub === 'head-bonk') {
    return 'NO HARD HAT · BONK'
  }
  return 'PHRASE RESTART'
}

// Floating Dash gameplay HUD with song picker, Drums/Melody Human/AI roles, and shared difficulty
export function DashHud({
  snapshot,
  songs,
  cameraPreset,
  onCameraPresetChange,
  cameraPerspective,
  onCameraPerspectiveChange,
  onPlayOrRestart,
  onPause,
  onResume,
  onStop,
  onSongChange,
  onRolesChange,
  onDifficultyChange,
  onBpmChange,
}: DashHudProps) {
  const isHardcore = snapshot.difficulty === 'hardcore'
  const showFlubBanner =
    snapshot.lastFlub !== null &&
    snapshot.lastFlubAgeSec !== null &&
    snapshot.lastFlubAgeSec < 1.4

  let statusTone: BadgeTone = 'info'
  let statusLabel = `PHRASE ${snapshot.sectionIndex + 1}/${snapshot.sectionCount} · ${snapshot.sectionTitle}`
  if (snapshot.songCompleted) {
    statusTone = 'success'
    statusLabel = 'DASH COMPLETE · FULL RUN'
  } else if (showFlubBanner && snapshot.lastFlub) {
    statusTone = isHardcore ? 'danger' : 'warn'
    statusLabel = formatFlubKind(snapshot.lastFlub)
  } else if (snapshot.running && snapshot.localBeat < 0) {
    statusTone = 'accent'
    statusLabel = 'COUNT-IN · GET READY'
  } else if (snapshot.tempoScale < 1) {
    statusTone = 'warn'
    statusLabel = `LEARN · ${Math.round(snapshot.tempoScale * 100)}% TEMPO`
  }

  return (
    <section className="game-hud" aria-label="Dash co-op gameplay controls and metrics">
      <div className="game-hud-toolbar">
        {/* Transport controls */}
        <div className="hud-controls">
          <Button
            variant="primary"
            size="sm"
            title={snapshot.running || snapshot.paused ? 'Restart Dash run' : 'Start Dash run (Enter)'}
            onClick={onPlayOrRestart}
          >
            {snapshot.running || snapshot.paused ? 'Restart' : 'Start Run'}
          </Button>
          {snapshot.running && (
            <Button variant="ghost" size="sm" title="Pause (Esc)" onClick={onPause}>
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

        {/* Song selector, role assignment, difficulty, and BPM */}
        <div className="hud-tuning-inline">
          <label className="hud-field">
            <Select
              size="sm"
              aria-label="Dash song"
              value={snapshot.songId}
              onChange={(event) => {
                onSongChange(event.target.value)
              }}
            >
              {songs.map((song) => (
                <option key={song.project.id} value={song.project.id}>
                  {song.project.title} ({song.melodyInstrument.name})
                </option>
              ))}
            </Select>
          </label>

          <div className="hud-field">
            <span>Drums</span>
            <SegmentedControl<DashRoleController>
              size="sm"
              ariaLabel="Drums player controller"
              value={snapshot.roles.drums}
              onChange={(controller) => {
                onRolesChange({ drums: controller })
              }}
              options={[
                { value: 'human', label: 'Human' },
                { value: 'ai', label: 'AI' },
              ]}
            />
          </div>

          <div className="hud-field">
            <span>Melody</span>
            <SegmentedControl<DashRoleController>
              size="sm"
              ariaLabel="Melody player controller"
              value={snapshot.roles.melody}
              onChange={(controller) => {
                onRolesChange({ melody: controller })
              }}
              options={[
                { value: 'human', label: 'Human' },
                { value: 'ai', label: 'AI' },
              ]}
            />
          </div>

          <div className="hud-field">
            <span>Mode</span>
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
            <span>BPM {Math.round(snapshot.bpm)}</span>
            <Slider
              aria-label="Dash tempo"
              min={60}
              max={140}
              step={2}
              value={Math.round(snapshot.bpm)}
              onChange={(event) => {
                onBpmChange(Number(event.target.value))
              }}
            />
          </label>

          {/* 3D camera angle and orthographic/perspective blend controls */}
          <label className="hud-field">
            <Select
              size="sm"
              aria-label="Camera angle"
              value={cameraPreset}
              onChange={(event) => {
                onCameraPresetChange(event.target.value as TraversalCameraPreset)
              }}
            >
              <option value="side">Cam: Side</option>
              <option value="angled">Cam: 3/4</option>
              <option value="overhead">Cam: Overhead</option>
            </Select>
          </label>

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
              onChange={(event) => {
                onCameraPerspectiveChange(Number(event.target.value) / 100)
              }}
            />
          </label>
        </div>

        {/* Live Dash status and hit counters */}
        <div className="hud-stats">
          <Badge tone={statusTone} size="sm">
            {statusLabel}
          </Badge>
          <span className="hud-stat">
            <strong>{snapshot.stats.melodyHits}</strong> Boards
          </span>
          <span className="hud-stat">
            <strong>{snapshot.stats.drumHits}</strong> Clears
          </span>
          <span className="hud-stat">
            <strong>{snapshot.stats.streak}</strong> Streak
          </span>
        </div>
      </div>
    </section>
  )
}
