import type { WebAudioBackingEngine } from '../audio'
import {
  BOSS_ECHO_FIXTURE,
  BeatTransport,
  OnsetJudge,
  TIMING_WINDOW_PRESETS,
  TRAVERSAL_FIXTURES,
  applyJudgmentToStats,
  createInitialPerformanceStats,
  type AudioClock,
  type ConsequencePolicyId,
  type DrumVoice,
  type JudgmentResult,
  type MusicalFixture,
  type PerformanceEvent,
  type PerformanceStats,
  type TimingPresetId,
  type TransportPosition,
} from '../music-core'

export type ExperienceMode = 'jam' | 'traversal' | 'boss'

export interface ActionPulse {
  readonly id: number
  readonly voice: DrumVoice
  readonly grade: JudgmentResult['grade'] | 'boss-call'
  readonly rawBeat: number
  ageSec: number
  readonly durationSec: number
}

export interface JudgmentCallout {
  readonly id: number
  readonly text: string
  readonly color: string
  readonly voice: DrumVoice
  ageSec: number
  readonly durationSec: number
}

export interface GameSessionSnapshot {
  readonly mode: ExperienceMode
  readonly fixtureId: string
  readonly bpm: number
  readonly timingPreset: TimingPresetId
  readonly policy: ConsequencePolicyId
  readonly running: boolean
  readonly paused: boolean
  readonly position: TransportPosition
  readonly stats: PerformanceStats
  readonly showSpatialCues: boolean
  readonly chordsEnabled: boolean
  readonly clickEnabled: boolean
}

const LOOKAHEAD_SEC = 0.14

// Coordinates Wave 2 transport, backing lookahead scheduling, onset judgment, and action feedback
export class GameSession {
  private readonly clock: AudioClock
  private readonly backing: WebAudioBackingEngine
  readonly transport: BeatTransport
  readonly judge: OnsetJudge

  private mode: ExperienceMode = 'jam'
  private fixture: MusicalFixture = TRAVERSAL_FIXTURES[0]
  private timingPreset: TimingPresetId = 'generous'
  private policy: ConsequencePolicyId = 'energy'
  private showSpatialCues = true
  private stats: PerformanceStats = createInitialPerformanceStats()

  // Live visual feedback collections consumed by Traversal, Boss, and Spatial Cue renderers
  readonly pulses: ActionPulse[] = []
  readonly callouts: JudgmentCallout[] = []
  readonly shatteredNoteKeys = new Set<string>()
  readonly hitNoteKeys = new Set<string>()
  readonly missedNoteKeys = new Set<string>()

  runnerJumpAgeSec: number | null = null
  runnerShieldGlow = 0
  snareSlashAgeSec: number | null = null
  bossPulse = 0
  bossDamageFlash = 0
  bossBloomProgress = 0
  lastBossCallVoice: DrumVoice | null = null

  private scheduledClicks = new Set<number>()
  private scheduledChords = new Set<string>()
  private scheduledBossCues = new Set<string>()
  private nextVisualId = 1

  constructor({
    clock,
    backing,
  }: {
    clock: AudioClock
    backing: WebAudioBackingEngine
  }) {
    this.clock = clock
    this.backing = backing
    this.transport = new BeatTransport({
      bpm: this.fixture.defaultBpm,
      beatsPerMeasure: this.fixture.beatsPerMeasure,
      loopBeats: this.fixture.totalBeats,
      countInBeats: 4,
    })
    this.judge = new OnsetJudge({
      expected: this.fixture.expectedDrums,
      loopBeats: this.fixture.totalBeats,
      windows: TIMING_WINDOW_PRESETS[this.timingPreset],
    })
  }

  getMode(): ExperienceMode {
    return this.mode
  }

  getFixture(): MusicalFixture {
    return this.fixture
  }

  getStats(): PerformanceStats {
    return this.stats
  }

  getShowSpatialCues(): boolean {
    return this.showSpatialCues
  }

  setShowSpatialCues(show: boolean): void {
    this.showSpatialCues = show
  }

  setMode(mode: ExperienceMode): void {
    if (this.mode === mode) {
      return
    }
    this.stop()
    this.mode = mode

    if (mode === 'boss') {
      this.applyFixture(BOSS_ECHO_FIXTURE)
    } else if (mode === 'traversal' && this.fixture.id === BOSS_ECHO_FIXTURE.id) {
      this.applyFixture(TRAVERSAL_FIXTURES[0])
    }
  }

  setTraversalFixture(fixtureId: string): void {
    const found = TRAVERSAL_FIXTURES.find((f) => f.id === fixtureId)
    if (!found) {
      return
    }
    const wasRunning = this.transport.isRunning()
    this.stop()
    this.applyFixture(found)
    if (wasRunning && this.mode === 'traversal') {
      this.start()
    }
  }

  setBpm(bpm: number): void {
    const audioNow = this.clock.now().audioTimeSec
    this.transport.setBpm(bpm, audioNow)
  }

  setTimingPreset(preset: TimingPresetId): void {
    this.timingPreset = preset
    this.judge.setWindows(TIMING_WINDOW_PRESETS[preset])
  }

  setPolicy(policy: ConsequencePolicyId): void {
    this.policy = policy
  }

  setChordsEnabled(enabled: boolean): void {
    this.backing.setChordsEnabled(enabled)
  }

  setClickEnabled(enabled: boolean): void {
    this.backing.setClickEnabled(enabled)
  }

  start(): void {
    this.resetRunState()
    const audioNow = this.clock.now().audioTimeSec
    this.transport.start(audioNow + 0.05)
  }

  // Freeze transport and silence scheduled backing audio when window loses focus
  pause(): void {
    if (!this.transport.isRunning()) {
      return
    }
    const audioNow = this.clock.now().audioTimeSec
    this.transport.pause(audioNow)
    this.backing.stopAll()
    this.scheduledClicks.clear()
    this.scheduledChords.clear()
    this.scheduledBossCues.clear()
  }

  // Resume from the paused beat position
  resume(): void {
    if (!this.transport.isPaused()) {
      return
    }
    const audioNow = this.clock.now().audioTimeSec
    this.transport.resume(audioNow + 0.05)
  }

  stop(): void {
    this.transport.stop()
    this.backing.stopAll()
    this.resetRunState()
  }

  restart(): void {
    this.stop()
    this.start()
  }

  getSnapshot(): GameSessionSnapshot {
    const audioNow = this.clock.now().audioTimeSec
    return {
      mode: this.mode,
      fixtureId: this.fixture.id,
      bpm: this.transport.getBpm(),
      timingPreset: this.timingPreset,
      policy: this.policy,
      running: this.transport.isRunning(),
      paused: this.transport.isPaused(),
      position: this.transport.getPosition(audioNow),
      stats: this.stats,
      showSpatialCues: this.showSpatialCues,
      chordsEnabled: this.backing.isChordsEnabled(),
      clickEnabled: this.backing.isClickEnabled(),
    }
  }

  // Evaluate a live drum performance event against the active mode without suppressing expression
  handlePerformanceEvent(event: PerformanceEvent): void {
    if (this.mode === 'jam' || event.kind !== 'note-on' || !event.voice) {
      return
    }

    const voice = event.voice

    // Trigger immediate physical expression regardless of timing judgment
    if (voice === 'kick') {
      this.runnerJumpAgeSec = 0
    } else if (voice === 'snare') {
      this.snareSlashAgeSec = 0
    } else if (voice === 'hihat-closed' || voice === 'hihat-open') {
      this.runnerShieldGlow = Math.min(1, this.runnerShieldGlow + 0.45)
    }

    if (!this.transport.isRunning() || this.stats.failed) {
      return
    }

    const rawBeat = this.transport.getRawBeat(event.audioTimeSec)
    const bpm = this.transport.getBpm()
    const result = this.judge.evaluateHit({ voice, rawBeat, bpm })

    this.applyJudgment(result, rawBeat)
  }

  // Advance audio lookahead scheduling, miss sweeping, and visual animation timers each frame
  step(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))

    if (this.runnerJumpAgeSec !== null) {
      this.runnerJumpAgeSec += dt
      if (this.runnerJumpAgeSec > 0.52) {
        this.runnerJumpAgeSec = null
      }
    }
    if (this.snareSlashAgeSec !== null) {
      this.snareSlashAgeSec += dt
      if (this.snareSlashAgeSec > 0.28) {
        this.snareSlashAgeSec = null
      }
    }
    this.runnerShieldGlow = Math.max(0, this.runnerShieldGlow - dt * 1.4)
    this.bossPulse = Math.max(0, this.bossPulse - dt * 3.2)
    this.bossDamageFlash = Math.max(0, this.bossDamageFlash - dt * 3.5)

    for (let i = this.pulses.length - 1; i >= 0; i -= 1) {
      this.pulses[i].ageSec += dt
      if (this.pulses[i].ageSec >= this.pulses[i].durationSec) {
        this.pulses.splice(i, 1)
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i -= 1) {
      this.callouts[i].ageSec += dt
      if (this.callouts[i].ageSec >= this.callouts[i].durationSec) {
        this.callouts.splice(i, 1)
      }
    }

    if (this.mode === 'jam' || !this.transport.isRunning() || this.stats.failed) {
      return
    }

    const audioNow = this.clock.now().audioTimeSec
    const currentBeat = this.transport.getRawBeat(audioNow)
    const horizonBeat = this.transport.getRawBeat(audioNow + LOOKAHEAD_SEC)
    const bpm = this.transport.getBpm()

    // Schedule upcoming metronome clicks, chord pads, and boss telegraph cues
    this.scheduleUpcomingAudio(currentBeat, horizonBeat, bpm)

    // Sweep expired expected notes as misses
    const misses = this.judge.collectMisses(currentBeat, bpm)
    for (const miss of misses) {
      this.applyJudgment(miss, currentBeat)
    }
  }

  private applyFixture(fixture: MusicalFixture): void {
    this.fixture = fixture
    this.transport.setLoopBeats(fixture.totalBeats)
    this.transport.setBpm(fixture.defaultBpm, this.clock.now().audioTimeSec)
    this.judge.setFixture(fixture.expectedDrums, fixture.totalBeats)
  }

  private resetRunState(): void {
    this.judge.reset()
    this.stats = createInitialPerformanceStats()
    this.pulses.length = 0
    this.callouts.length = 0
    this.shatteredNoteKeys.clear()
    this.hitNoteKeys.clear()
    this.missedNoteKeys.clear()
    this.scheduledClicks.clear()
    this.scheduledChords.clear()
    this.scheduledBossCues.clear()
    this.runnerJumpAgeSec = null
    this.snareSlashAgeSec = null
    this.runnerShieldGlow = 0
    this.bossPulse = 0
    this.bossDamageFlash = 0
    this.bossBloomProgress = 0
    this.lastBossCallVoice = null
  }

  private applyJudgment(result: JudgmentResult, rawBeat: number): void {
    this.stats = applyJudgmentToStats({
      state: this.stats,
      judgment: result,
      policy: this.policy,
    })

    if (result.expectedId) {
      const key = `${result.loopIteration}:${result.expectedId}`
      if (result.grade === 'miss') {
        this.missedNoteKeys.add(key)
      } else {
        this.hitNoteKeys.add(key)
        if (result.voice === 'snare') {
          this.shatteredNoteKeys.add(key)
        }
      }
    }

    if (this.mode === 'boss') {
      if (result.grade === 'perfect' || result.grade === 'good') {
        this.bossDamageFlash = 1
        this.bossBloomProgress = Math.min(1, this.bossBloomProgress + 0.055)
      } else if (result.grade === 'miss') {
        this.bossPulse = 1
      }
    }

    this.pulses.push({
      id: this.nextVisualId++,
      voice: result.voice,
      grade: result.grade,
      rawBeat,
      ageSec: 0,
      durationSec: 0.42,
    })

    if (result.grade !== 'extra') {
      const label =
        result.grade === 'perfect'
          ? 'PERFECT'
          : result.grade === 'good'
            ? result.timing === 'early'
              ? 'GOOD · EARLY'
              : result.timing === 'late'
                ? 'GOOD · LATE'
                : 'GOOD'
            : 'MISS'
      const color =
        result.grade === 'perfect'
          ? '#34d399'
          : result.grade === 'good'
            ? '#fbbf24'
            : '#f87171'

      this.callouts.push({
        id: this.nextVisualId++,
        text: label,
        color,
        voice: result.voice,
        ageSec: 0,
        durationSec: 0.65,
      })
    }

    // Stop backing audio immediately if Challenge mode fails
    if (this.stats.failed) {
      this.backing.stopAll()
    }
  }

  private scheduleUpcomingAudio(
    currentBeat: number,
    horizonBeat: number,
    bpm: number,
  ): void {
    const firstBeat = Math.floor(currentBeat)
    const lastBeat = Math.floor(horizonBeat)

    for (let beat = firstBeat; beat <= lastBeat; beat += 1) {
      if (beat >= currentBeat - 0.05 && !this.scheduledClicks.has(beat)) {
        this.scheduledClicks.add(beat)
        const timeSec = this.transport.rawBeatToAudioTime(beat)
        const accented = ((beat % this.fixture.beatsPerMeasure) + this.fixture.beatsPerMeasure) %
          this.fixture.beatsPerMeasure === 0
        this.backing.scheduleClick({ timeSec, accented })
      }
    }

    if (horizonBeat < 0) {
      return
    }

    const startLoop = Math.max(0, Math.floor(Math.max(0, currentBeat) / this.fixture.totalBeats))
    const endLoop = Math.floor(horizonBeat / this.fixture.totalBeats)

    for (let loop = startLoop; loop <= endLoop; loop += 1) {
      // Schedule sustained harmony chords
      for (const chord of this.fixture.chords) {
        const targetBeat = loop * this.fixture.totalBeats + chord.beat
        const key = `${loop}:${chord.id}`
        if (
          targetBeat >= currentBeat - 0.05 &&
          targetBeat <= horizonBeat &&
          !this.scheduledChords.has(key)
        ) {
          this.scheduledChords.add(key)
          this.backing.scheduleChord({
            chord,
            startTimeSec: this.transport.rawBeatToAudioTime(targetBeat),
            durationSec: (chord.durationBeats * 60) / bpm,
          })
        }
      }

      // Schedule Boss Echo telegraph sounds and pulses
      if (this.mode === 'boss') {
        for (const note of this.fixture.expectedDrums) {
          if (note.role !== 'boss') {
            continue
          }
          const targetBeat = loop * this.fixture.totalBeats + note.beat
          const key = `${loop}:${note.id}`
          if (
            targetBeat >= currentBeat - 0.05 &&
            targetBeat <= horizonBeat &&
            !this.scheduledBossCues.has(key)
          ) {
            this.scheduledBossCues.add(key)
            this.backing.scheduleBossCue({
              voice: note.voice,
              timeSec: this.transport.rawBeatToAudioTime(targetBeat),
            })
            this.bossPulse = 1
            this.lastBossCallVoice = note.voice
            this.pulses.push({
              id: this.nextVisualId++,
              voice: note.voice,
              grade: 'boss-call',
              rawBeat: targetBeat,
              ageSec: 0,
              durationSec: 0.48,
            })
          }
        }
      }
    }
  }
}
