import type { BackingScheduler } from '../audio'
import type { RawHitRecord, SectionAttemptRecord } from '../telemetry/playtestTelemetry'
import {
  BeatTransport,
  SectionTracker,
  TIMING_WINDOW_PRESETS,
  TRAVERSAL_SONGS,
  applyJudgmentToStats,
  createInitialPerformanceStats,
  type AudioClock,
  type ConsequencePolicyId,
  type DifficultyMode,
  type AdaptiveMasteryConfig,
  type DrumVoice,
  type MeasureChunk,
  type JudgmentResult,
  type PerformanceEvent,
  type PerformanceStats,
  type SectionOutcome,
  type SectionProgressSnapshot,
  type SectionRun,
  type SongChart,
  type SongSection,
  type TimingPresetId,
  type TransportPosition,
} from '../music-core'
import { HeroState } from './traversal/heroState'
import { getBossCallResponsePhase, type BossCallPhase } from './traversal/encounters'

export type ExperienceMode = 'jam' | 'traversal' | 'dash' | 'synth' | 'studio' | 'practice'

export interface CustomBackingScheduler {
  scheduleTraversalWindow(params: {
    readonly runId: number
    readonly sectionId: string
    readonly sectionStartBeat: number
    readonly sectionTotalBeats: number
    readonly currentBeat: number
    readonly horizonBeat: number
    readonly bpm: number
    readonly beatToAudioTime: (rawBeat: number) => number
  }): void
  stopAll(): void
}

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

export interface OutcomeBannerState {
  readonly outcome: SectionOutcome
  ageSec: number
  readonly durationSec: number
}

export interface BossPhaseSnapshot {
  readonly bossName: string
  readonly phase: BossCallPhase
  readonly barInPhase: number
  readonly phaseBars: number
}

export interface GameSessionSnapshot {
  readonly mode: ExperienceMode
  readonly songId: string
  readonly bpm: number
  readonly tempoScale: number
  readonly recommendedBpm: number
  readonly chunk: MeasureChunk | null
  readonly adaptiveEnabled: boolean
  readonly difficulty: DifficultyMode
  readonly timingPreset: TimingPresetId
  readonly policy: ConsequencePolicyId
  readonly running: boolean
  readonly paused: boolean
  readonly position: TransportPosition
  readonly stats: PerformanceStats
  readonly progress: SectionProgressSnapshot
  readonly outcomeBanner: OutcomeBannerState | null
  readonly bossPhase: BossPhaseSnapshot | null
  readonly showSpatialCues: boolean
  readonly chordsEnabled: boolean
  readonly clickEnabled: boolean
}

const LOOKAHEAD_SEC = 0.14

export const DEFAULT_ADAPTIVE_CONFIG: AdaptiveMasteryConfig = {
  enablePhraseChunking: true,
  enableTempoScaling: true,
  chunkFailThreshold: 2,
  chunkMeasures: 1,
  tempoFailThreshold: 2,
}

// Coordinates transport, multi-section song progression, crescendo backing, and live visuals
export class GameSession {
  private readonly clock: AudioClock
  private readonly backing: BackingScheduler
  private readonly customBacking: CustomBackingScheduler | null
  readonly transport: BeatTransport
  readonly tracker: SectionTracker

  private mode: ExperienceMode = 'jam'
  private song: SongChart = TRAVERSAL_SONGS[0]
  private customSongActive = false
  private adaptiveEnabled: boolean
  private difficulty: DifficultyMode = 'learn'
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

  outcomeBanner: OutcomeBannerState | null = null
  bossDefeatedAgeSec: number | null = null
  readonly hero = new HeroState()
  bossPulse = 0
  lastBossCallVoice: DrumVoice | null = null

  private scheduledClicks = new Set<number>()
  private scheduledChords = new Set<string>()
  private scheduledBossCues = new Set<string>()
  private scheduledBackingDrums = new Set<string>()
  private currentRunRawHits: RawHitRecord[] = []
  private telemetryListener:
    | ((record: Omit<SectionAttemptRecord, 'id' | 'timestamp' | 'sessionId' | 'playerTag'>) => void)
    | null = null
  private nextVisualId = 1

  constructor({
    clock,
    backing,
    customBacking = null,
    adaptiveMastery = true,
  }: {
    clock: AudioClock
    backing: BackingScheduler
    customBacking?: CustomBackingScheduler | null
    adaptiveMastery?: boolean
  }) {
    this.adaptiveEnabled = adaptiveMastery
    this.clock = clock
    this.backing = backing
    this.customBacking = customBacking
    this.transport = new BeatTransport({
      bpm: this.song.defaultBpm,
      beatsPerMeasure: this.song.beatsPerMeasure,
      loopBeats: 16,
      countInBeats: 4,
    })
    this.tracker = new SectionTracker({
      chart: this.song,
      windows: TIMING_WINDOW_PRESETS[this.timingPreset],
      adaptiveConfig: this.adaptiveEnabled ? DEFAULT_ADAPTIVE_CONFIG : {},
    })
  }

  // Toggle adaptive phrase chunking and tempo scaling; disabling restores the song's tempo
  setAdaptiveMastery(enabled: boolean): void {
    this.adaptiveEnabled = enabled
    this.tracker.setAdaptiveConfig(enabled ? DEFAULT_ADAPTIVE_CONFIG : {})
    if (!enabled && this.mode === 'traversal' && !this.customSongActive) {
      this.transport.setBpm(this.song.defaultBpm, this.clock.now().audioTimeSec)
    }
  }

  getDifficulty(): DifficultyMode {
    return this.difficulty
  }

  // Switch between shared learn (adaptive) and hardcore (instant phrase restart on flub) difficulty
  setDifficulty(difficulty: DifficultyMode): void {
    this.difficulty = difficulty
    this.setAdaptiveMastery(difficulty === 'learn')
  }

  getMode(): ExperienceMode {
    return this.mode
  }

  // Register a callback to receive every completed section attempt (including raw hit timings)
  setTelemetryListener(
    listener:
      | ((record: Omit<SectionAttemptRecord, 'id' | 'timestamp' | 'sessionId' | 'playerTag'>) => void)
      | null,
  ): void {
    this.telemetryListener = listener
  }

  getSong(): SongChart {
    return this.song
  }

  getActiveRun(): SectionRun {
    return this.tracker.getActiveRun()
  }

  getPreviousRun(): SectionRun | null {
    return this.tracker.getPreviousRun()
  }

  getProjectedNextSection(): SongSection {
    return this.tracker.getProjectedNextSection()
  }

  getTimingPreset(): TimingPresetId {
    return this.timingPreset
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

    if (mode === 'traversal' && this.song.mode !== 'traversal') {
      this.customSongActive = false
      this.applySong(TRAVERSAL_SONGS[0])
    }
  }

  setTraversalSong(songId: string): void {
    const found = TRAVERSAL_SONGS.find((s) => s.id === songId)
    if (!found) {
      return
    }
    const wasRunning = this.transport.isRunning()
    this.stop()
    this.customSongActive = false
    this.applySong(found)
    if (wasRunning && this.mode === 'traversal') {
      this.start()
    }
  }

  // Load a compiled Studio SongProject chart into Traversal mode with multi-lane synth backing
  setCustomTraversalSong(chart: SongChart): void {
    this.stop()
    this.customSongActive = true
    this.applySong(chart)
  }

  isCustomSongActive(): boolean {
    return this.customSongActive
  }

  setBpm(bpm: number): void {
    const audioNow = this.clock.now().audioTimeSec
    this.transport.setBpm(bpm, audioNow)
  }

  setTimingPreset(preset: TimingPresetId): void {
    this.timingPreset = preset
    this.tracker.setWindows(TIMING_WINDOW_PRESETS[preset])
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

  setHiHatPedalDown(down: boolean): void {
    this.hero.setHiHatPedalDown(down)
  }

  start(): void {
    this.resetRunState()
    const audioNow = this.clock.now().audioTimeSec
    this.transport.start(audioNow + 0.05)
  }

  // Start mid-song at a raw beat (negative beats act as a shortened count-in)
  startAtBeat(rawBeat: number): void {
    this.resetRunState()
    this.transport.startAtBeat({ audioTimeSec: this.clock.now().audioTimeSec, beat: rawBeat })
  }

  // Freeze transport and silence scheduled backing audio when window loses focus
  pause(): void {
    if (!this.transport.isRunning()) {
      return
    }
    const audioNow = this.clock.now().audioTimeSec
    this.transport.pause(audioNow)
    this.backing.stopAll()
    this.customBacking?.stopAll()
    this.scheduledClicks.clear()
    this.scheduledChords.clear()
    this.scheduledBossCues.clear()
    this.scheduledBackingDrums.clear()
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
    this.customBacking?.stopAll()
    this.resetRunState()
  }

  restart(): void {
    this.stop()
    this.start()
  }

  // Jump directly to a specific section and begin playing from a fresh count-in
  jumpToSection(sectionIndex: number): void {
    this.transport.stop()
    this.backing.stopAll()
    this.customBacking?.stopAll()
    this.resetRunState()
    this.tracker.jumpToSection(sectionIndex)
    const audioNow = this.clock.now().audioTimeSec
    this.transport.start(audioNow + 0.05)
  }

  getSnapshot(): GameSessionSnapshot {
    const audioNow = this.clock.now().audioTimeSec
    const position = this.transport.getPosition(audioNow)
    const activeRun = this.tracker.getActiveRun()
    const boss = activeRun.section.boss
    let bossPhase: BossPhaseSnapshot | null = null
    if (
      boss &&
      position.rawBeat >= activeRun.startBeat &&
      this.bossDefeatedAgeSec === null &&
      !this.tracker.isSongCompleted()
    ) {
      const info = getBossCallResponsePhase({
        section: activeRun.section,
        startBeat: activeRun.startBeat,
        rawBeat: position.rawBeat,
      })
      if (info) {
        bossPhase = {
          bossName: boss.name,
          phase: info.phase,
          barInPhase: info.barInPhase,
          phaseBars: info.phaseBars,
        }
      }
    }

    const progress = this.tracker.getSnapshot()
    return {
      mode: this.mode,
      songId: this.song.id,
      bpm: this.transport.getBpm(),
      tempoScale: progress.tempoScale,
      recommendedBpm: progress.recommendedBpm,
      chunk: progress.isolation?.chunk ?? null,
      adaptiveEnabled: this.adaptiveEnabled,
      difficulty: this.difficulty,
      timingPreset: this.timingPreset,
      policy: this.policy,
      running: this.transport.isRunning(),
      paused: this.transport.isPaused(),
      position,
      stats: this.stats,
      progress,
      outcomeBanner: this.outcomeBanner ? { ...this.outcomeBanner } : null,
      bossPhase,
      showSpatialCues: this.showSpatialCues,
      chordsEnabled: this.backing.isChordsEnabled(),
      clickEnabled: this.backing.isClickEnabled(),
    }
  }

  // Evaluate a live drum performance event against the active section without suppressing expression
  handlePerformanceEvent(event: PerformanceEvent): void {
    if (
      this.mode === 'jam' ||
      this.mode === 'synth' ||
      this.mode === 'studio' ||
      this.mode === 'practice' ||
      event.kind !== 'note-on' ||
      !event.voice
    ) {
      return
    }

    const voice = event.voice

    // Trigger immediate physical expression regardless of timing judgment
    this.hero.onInput({ voice, bpm: this.transport.getBpm() })

    if (!this.transport.isRunning() || this.stats.failed) {
      return
    }

    const rawBeat = this.transport.getRawBeat(event.audioTimeSec)
    const bpm = this.transport.getBpm()
    const runStartBeat = this.tracker.getActiveRun().startBeat
    const result = this.tracker.evaluateHit({ voice, rawBeat, bpm })
    if (result) {
      // Record every hit's raw timing for offline difficulty and frustration analysis
      this.currentRunRawHits.push({
        voice,
        rawBeat: Math.round(rawBeat * 1000) / 1000,
        localBeat: Math.round((rawBeat - runStartBeat) * 1000) / 1000,
        deltaMs: Math.round(result.deltaMs * 10) / 10,
        grade: result.grade,
        shadowed: Boolean(result.shadowed),
        velocity: Math.round(event.velocity * 1000) / 1000,
        audioTimeSec: Math.round(event.audioTimeSec * 1000) / 1000,
      })
      this.applyJudgment(result, rawBeat)
    }
  }

  // Advance audio lookahead scheduling, section evaluation, and visual animation timers each frame
  step(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))

    this.hero.step(dt)
    this.bossPulse = Math.max(0, this.bossPulse - dt * 3.2)
    if (this.bossDefeatedAgeSec !== null) {
      this.bossDefeatedAgeSec += dt
    }

    if (this.outcomeBanner) {
      this.outcomeBanner.ageSec += dt
      if (this.outcomeBanner.ageSec >= this.outcomeBanner.durationSec) {
        this.outcomeBanner = null
      }
    }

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

    if (
      this.mode === 'jam' ||
      this.mode === 'synth' ||
      this.mode === 'studio' ||
      this.mode === 'practice' ||
      !this.transport.isRunning() ||
      this.stats.failed
    ) {
      return
    }

    const audioNow = this.clock.now().audioTimeSec
    const currentBeat = this.transport.getRawBeat(audioNow)
    const bpm = this.transport.getBpm()

    // Sweep expired expected notes and evaluate Pass/Retry phrase transitions
    const { misses, heldResults, outcome } = this.tracker.advance({ rawBeat: currentBeat, bpm })
    for (const miss of misses) {
      this.applyJudgment(miss, currentBeat)
    }
    for (const held of heldResults) {
      this.applyJudgment(held, currentBeat)
    }

    if (outcome) {
      this.applyAdaptiveTempo(audioNow)
      const finishedRun = this.tracker.getPreviousRun()
      if (this.telemetryListener && finishedRun && this.mode === 'traversal') {
        this.telemetryListener({
          songId: this.song.id,
          songVersion: this.song.version ?? '1.0.0',
          mode: this.mode,
          bpm,
          timingPreset: this.timingPreset,
          sectionId: finishedRun.section.id,
          sectionIndex: finishedRun.sectionIndex,
          sectionTitle: finishedRun.section.title,
          attemptNumber: finishedRun.attemptNumber,
          isolationLabel: finishedRun.isolation?.label ?? null,
          hits: finishedRun.hits,
          misses: finishedRun.misses,
          extraHits: finishedRun.extraHits,
          shadowedHits: finishedRun.shadowedHits,
          totalExpected: finishedRun.totalExpected,
          accuracyPct: outcome.accuracyPct,
          requiredPct: outcome.requiredPct,
          passed: outcome.status !== 'retrying',
          status: outcome.status,
          rawHits: [...this.currentRunRawHits],
        })
      }
      this.currentRunRawHits = []

      if (outcome.status === 'song-complete' && finishedRun?.section.boss) {
        this.bossDefeatedAgeSec = 0
      }

      this.outcomeBanner = {
        outcome,
        ageSec: 0,
        durationSec: outcome.status === 'song-complete' ? 3.5 : 2.3,
      }
      this.backing.playPhraseOutcomeStinger(outcome.status)
    }

    // Re-read BPM and lookahead horizon after any adaptive tempo change on a section boundary
    const scheduleBpm = this.transport.getBpm()
    const scheduleHorizonBeat = this.transport.getRawBeat(audioNow + LOOKAHEAD_SEC)

    // Schedule upcoming clicks, intensity-layered chords, and Traversal boss call cues
    this.scheduleUpcomingAudio(currentBeat, scheduleHorizonBeat, scheduleBpm)
  }

  // Step the transport to the tracker's recommended tempo only on attempt boundaries
  private applyAdaptiveTempo(audioNow: number): void {
    if (!this.adaptiveEnabled || this.mode !== 'traversal' || this.customSongActive) {
      return
    }
    const target = this.tracker.getSnapshot().recommendedBpm
    if (Math.abs(target - this.transport.getBpm()) > 0.01) {
      this.transport.setBpm(target, audioNow)
    }
  }

  private applySong(song: SongChart): void {
    this.song = song
    this.transport.setBpm(song.defaultBpm, this.clock.now().audioTimeSec)
    this.tracker.setChart(song)
  }

  private resetRunState(): void {
    this.tracker.reset()
    this.stats = createInitialPerformanceStats()
    this.pulses.length = 0
    this.callouts.length = 0
    this.shatteredNoteKeys.clear()
    this.hitNoteKeys.clear()
    this.missedNoteKeys.clear()
    this.scheduledClicks.clear()
    this.scheduledChords.clear()
    this.scheduledBossCues.clear()
    this.scheduledBackingDrums.clear()
    this.currentRunRawHits = []
    this.outcomeBanner = null
    this.bossDefeatedAgeSec = null
    this.hero.reset()
    this.bossPulse = 0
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
      this.hero.onJudged({ voice: result.voice, hit: result.grade !== 'miss' })
      if (result.grade === 'miss') {
        this.missedNoteKeys.add(key)
        if (this.difficulty === 'hardcore' && this.mode === 'traversal') {
          const sectionIndex = this.tracker.getActiveRun().sectionIndex
          this.backing.playPhraseOutcomeStinger('retrying')
          this.jumpToSection(sectionIndex)
          return
        }
      } else {
        this.hitNoteKeys.add(key)
        if (result.voice === 'snare') {
          this.shatteredNoteKeys.add(key)
        }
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

    if (result.grade === 'extra') {
      this.pushWrongHatHint(result.voice)
    }

    // Stop backing audio immediately if Challenge mode fails
    if (this.stats.failed) {
      this.backing.stopAll()
    }
  }

  // Point at the other hi-hat when the section only expects that one, e.g. open played for closed
  private pushWrongHatHint(voice: DrumVoice): void {
    const otherHat: Partial<Record<DrumVoice, DrumVoice>> = {
      'hihat-open': 'hihat-closed',
      'hihat-closed': 'hihat-open',
    }
    const expectedHat = otherHat[voice]
    if (!expectedHat) {
      return
    }

    // Only hint when the section wants the other hat and never this one
    const playerVoices = new Set(
      this.tracker
        .getActiveRun()
        .section.expectedDrums.filter((note) => note.role !== 'boss')
        .map((note) => note.voice),
    )
    if (!playerVoices.has(expectedHat) || playerVoices.has(voice)) {
      return
    }

    if (voice === 'hihat-open' && expectedHat === 'hihat-closed') {
      this.hero.triggerMissingStickAlert()
    }

    this.callouts.push({
      id: this.nextVisualId++,
      text: expectedHat === 'hihat-closed' ? 'HOLD PEDAL · CLOSED HAT' : 'OPEN HAT',
      color: expectedHat === 'hihat-closed' ? '#f87171' : '#fbbf24',
      voice: expectedHat,
      ageSec: 0,
      durationSec: 1.1,
    })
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
        const accented =
          ((beat % this.song.beatsPerMeasure) + this.song.beatsPerMeasure) %
            this.song.beatsPerMeasure ===
          0
        this.backing.scheduleClick({ timeSec, accented })
      }
    }

    if (horizonBeat < 0) {
      return
    }

    const run = this.tracker.getActiveRun()

    // Schedule either multi-lane Studio synth backing or default intensity-layered harmony chords
    if (this.customSongActive && this.customBacking) {
      this.customBacking.scheduleTraversalWindow({
        runId: run.runId,
        sectionId: run.section.id,
        sectionStartBeat: run.startBeat,
        sectionTotalBeats: run.section.totalBeats,
        currentBeat,
        horizonBeat,
        bpm,
        beatToAudioTime: (rawBeat) => this.transport.rawBeatToAudioTime(rawBeat),
      })
    } else {
      for (const chord of run.section.chords) {
        const targetBeat = run.startBeat + chord.beat
        const key = `${run.runId}:${chord.id}`
        if (
          targetBeat >= currentBeat - 0.12 &&
          targetBeat <= horizonBeat &&
          !this.scheduledChords.has(key)
        ) {
          this.scheduledChords.add(key)
          this.backing.scheduleChord({
            chord,
            startTimeSec: this.transport.rawBeatToAudioTime(targetBeat),
            durationSec: (chord.durationBeats * 60) / bpm,
            intensity: run.section.intensity,
            bpm,
          })
        }
      }
    }

    // Play dropped drum voices softly as automated backing during layer isolation
    if (this.mode === 'traversal' && run.backingDrums.length > 0) {
      for (const note of run.backingDrums) {
        const targetBeat = run.startBeat + note.beat
        const key = `${run.runId}:backing:${note.id}`
        if (
          targetBeat >= currentBeat - 0.12 &&
          targetBeat <= horizonBeat &&
          !this.scheduledBackingDrums.has(key)
        ) {
          this.scheduledBackingDrums.add(key)
          this.backing.scheduleBackingDrum({
            voice: note.voice,
            timeSec: this.transport.rawBeatToAudioTime(targetBeat),
          })
        }
      }
    }

    // Schedule boss call audio unless the boss has already been defeated or song is complete
    if (
      this.bossDefeatedAgeSec === null &&
      !this.tracker.isSongCompleted() &&
      this.mode === 'traversal' &&
      run.section.boss
    ) {
      for (const note of run.section.expectedDrums) {
        if (note.role !== 'boss') {
          continue
        }
        const targetBeat = run.startBeat + note.beat
        const key = `${run.runId}:${note.id}`
        if (
          targetBeat >= currentBeat - 0.12 &&
          targetBeat <= horizonBeat &&
          !this.scheduledBossCues.has(key)
        ) {
          this.scheduledBossCues.add(key)
          const timeSec = this.transport.rawBeatToAudioTime(targetBeat)
          if (this.mode === 'traversal') {
            this.backing.scheduleBossDrum({ voice: note.voice, timeSec })
          } else {
            this.backing.scheduleBossCue({ voice: note.voice, timeSec })
          }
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

    // Foreshadow boss rain clouds in pre-boss storm sections: fire a hi-hat call 1 bar before each hat
    if (
      this.bossDefeatedAgeSec === null &&
      this.mode === 'traversal' &&
      this.song.sections.some((s) => Boolean(s.boss))
    ) {
      const projected = this.tracker.getProjectedNextSection()
      const cloudSlices = [
        { section: run.section, startBeat: run.startBeat, tag: String(run.runId) },
        { section: projected, startBeat: run.endBeat, tag: `next:${run.runId}:${projected.id}` },
      ]
      for (const slice of cloudSlices) {
        if (slice.section.boss) {
          continue
        }
        for (const note of slice.section.expectedDrums) {
          if (note.voice !== 'hihat-closed' && note.voice !== 'hihat-open') {
            continue
          }
          const launchBeat = slice.startBeat + note.beat - this.song.beatsPerMeasure
          const key = `storm-launch:${slice.tag}:${note.id}`
          if (
            launchBeat >= currentBeat - 0.12 &&
            launchBeat <= horizonBeat &&
            !this.scheduledBossCues.has(key)
          ) {
            this.scheduledBossCues.add(key)
            const timeSec = this.transport.rawBeatToAudioTime(launchBeat)
            this.backing.scheduleBossDrum({ voice: note.voice, timeSec })
            this.pulses.push({
              id: this.nextVisualId++,
              voice: note.voice,
              grade: 'boss-call',
              rawBeat: launchBeat,
              ageSec: 0,
              durationSec: 0.48,
            })
          }
        }
      }
    }
  }
}
