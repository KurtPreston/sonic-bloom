import {
  BeatTransport,
  TIMING_WINDOW_PRESETS,
  computeEffectiveBpm,
  msToBeats,
  stepTempoScaleDown,
  stepTempoScaleUp,
  type AudioClock,
  type DifficultyMode,
  type DrumVoice,
  type PerformanceEvent,
  type TimingPresetId,
} from '../../music-core'
import type { DashEligibleSong, DashSectionSlice } from '../../song'
import {
  DASH_MIN_Y,
  actionForEncounter,
  buildDashSectionGeometry,
  computeDashPitchRange,
  dashEncounterForVoice,
  flubForEncounter,
  midiNoteToLabel,
  pitchToDashY,
  sampleDashRunnerY,
} from './dashGeometry'
import type {
  DashAudioCallbacks,
  DashBuilderPose,
  DashDrumEncounter,
  DashFlubKind,
  DashHazardSegment,
  DashOutlineTarget,
  DashPlacedSpringboard,
  DashRoleAssignment,
  DashRunnerActionKind,
  DashSnapshot,
  DashStats,
  DashTimedAction,
  SpringboardStatus,
} from './dashTypes'

export {
  DASH_CEILING_MARGIN,
  DASH_FLOOR_MARGIN,
  DASH_MAX_Y,
  DASH_MIN_Y,
  computeDashPitchRange,
  dashEncounterForVoice,
  midiNoteToLabel,
  pitchToDashY,
  sampleDashRunnerY,
} from './dashGeometry'

const COUNT_IN_BEATS = 4
const HARDCORE_RETRY_COUNT_IN_BEATS = 2
const PLACE_ANIM_DURATION_SEC = 0.32
const FLUB_ANIM_DURATION_SEC = 0.65

function createInitialStats(): DashStats {
  return {
    melodyHits: 0,
    melodyFlubs: 0,
    drumHits: 0,
    drumMisses: 0,
    streak: 0,
    bestStreak: 0,
    attempts: 1,
  }
}

// Deterministic Dash gameplay simulation: Runner Wamdag (drums) + Builder Wamdag (melody)
export class DashSession {
  private readonly clock: AudioClock
  private readonly callbacks: DashAudioCallbacks
  readonly transport: BeatTransport

  private song: DashEligibleSong
  private pitchRange: { readonly minMidi: number; readonly maxMidi: number }
  private sectionIndex = 0
  private difficulty: DifficultyMode = 'learn'
  private timingPreset: TimingPresetId = 'generous'
  private roles: DashRoleAssignment = { drums: 'human', melody: 'ai' }

  private outlines: DashOutlineTarget[] = []
  private springboards: DashPlacedSpringboard[] = []
  private encounters: DashDrumEncounter[] = []
  private hazards: DashHazardSegment[] = []

  private actions = new Map<DashRunnerActionKind, DashTimedAction<DashRunnerActionKind>>()
  private activeFlub: DashTimedAction<DashFlubKind> | null = null
  private builderPose: DashBuilderPose = {
    targetBeat: 0,
    targetY: DASH_MIN_Y + 0.5,
    placeAgeSec: PLACE_ANIM_DURATION_SEC,
    placeDurationSec: PLACE_ANIM_DURATION_SEC,
    lastStatus: null,
  }

  private stats: DashStats = createInitialStats()
  private sectionFailures = 0
  private tempoScale = 1
  private songCompleted = false
  private nextSpringboardId = 1
  clockSec = 0

  constructor({
    clock,
    song,
    callbacks = {},
  }: {
    readonly clock: AudioClock
    readonly song: DashEligibleSong
    readonly callbacks?: DashAudioCallbacks
  }) {
    this.clock = clock
    this.song = song
    this.callbacks = callbacks
    this.pitchRange = computeDashPitchRange(song.melodyEvents)
    this.transport = new BeatTransport({
      bpm: song.project.bpm,
      beatsPerMeasure: song.project.beatsPerMeasure,
      loopBeats: 16,
      countInBeats: COUNT_IN_BEATS,
    })
    this.loadSection(0)
  }

  getSong(): DashEligibleSong {
    return this.song
  }

  getSection(): DashSectionSlice {
    return this.song.sections[this.sectionIndex] ?? this.song.sections[0]
  }

  getPitchRange(): { readonly minMidi: number; readonly maxMidi: number } {
    return this.pitchRange
  }

  getOutlines(): readonly DashOutlineTarget[] {
    return this.outlines
  }

  getSpringboards(): readonly DashPlacedSpringboard[] {
    return this.springboards
  }

  getEncounters(): readonly DashDrumEncounter[] {
    return this.encounters
  }

  getHazards(): readonly DashHazardSegment[] {
    return this.hazards
  }

  getBuilderPose(): DashBuilderPose {
    return this.builderPose
  }

  getRoles(): DashRoleAssignment {
    return this.roles
  }

  setRoles(roles: DashRoleAssignment): void {
    this.roles = { ...roles }
  }

  getDifficulty(): DifficultyMode {
    return this.difficulty
  }

  setDifficulty(difficulty: DifficultyMode): void {
    this.difficulty = difficulty
    if (difficulty === 'hardcore') {
      this.tempoScale = 1
      this.transport.setBpm(this.song.project.bpm, this.clock.now().audioTimeSec)
    }
  }

  setTimingPreset(preset: TimingPresetId): void {
    this.timingPreset = preset
  }

  setBpm(bpm: number): void {
    const clamped = Math.max(40, Math.min(200, Math.round(bpm)))
    this.transport.setBpm(clamped, this.clock.now().audioTimeSec)
  }

  setSong(song: DashEligibleSong): void {
    const wasRunning = this.transport.isRunning()
    this.stop()
    this.song = song
    this.pitchRange = computeDashPitchRange(song.melodyEvents)
    this.tempoScale = 1
    this.sectionFailures = 0
    this.songCompleted = false
    this.transport.setBpm(song.project.bpm, this.clock.now().audioTimeSec)
    this.loadSection(0)
    if (wasRunning) {
      this.start()
    }
  }

  start(): void {
    this.songCompleted = false
    this.stats = createInitialStats()
    this.loadSection(this.sectionIndex)
    this.transport.start(this.clock.now().audioTimeSec + 0.05)
  }

  pause(): void {
    if (!this.transport.isRunning()) {
      return
    }
    this.transport.pause(this.clock.now().audioTimeSec)
  }

  resume(): void {
    if (!this.transport.isPaused()) {
      return
    }
    this.transport.resume(this.clock.now().audioTimeSec + 0.05)
  }

  stop(): void {
    this.transport.stop()
    this.loadSection(0)
  }

  restart(): void {
    this.stop()
    this.start()
  }

  // Query active Runner action progress (0..1) or null
  actionProgress(kind: DashRunnerActionKind): number | null {
    const action = this.actions.get(kind)
    return action ? Math.min(1, action.ageSec / action.durationSec) : null
  }

  // Query active flub reaction progress (0..1) or null
  flubProgress(): { readonly kind: DashFlubKind; readonly progress: number } | null {
    if (!this.activeFlub) {
      return null
    }
    return {
      kind: this.activeFlub.kind,
      progress: Math.min(1, this.activeFlub.ageSec / this.activeFlub.durationSec),
    }
  }

  getLocalBeat(): number {
    return this.transport.getRawBeat(this.clock.now().audioTimeSec)
  }

  getRunnerY(localBeat = this.getLocalBeat()): number {
    return sampleDashRunnerY({ localBeat, outlines: this.outlines })
  }

  getSnapshot(): DashSnapshot {
    const section = this.getSection()
    const baseBpm = this.song.project.bpm
    const bpm = this.transport.getBpm()
    return {
      songId: this.song.project.id,
      songTitle: this.song.project.title,
      sectionIndex: this.sectionIndex,
      sectionCount: this.song.sections.length,
      sectionTitle: section.title,
      bpm,
      baseBpm,
      tempoScale: bpm / Math.max(1, baseBpm),
      localBeat: this.getLocalBeat(),
      totalSectionBeats: section.totalBeats,
      running: this.transport.isRunning(),
      paused: this.transport.isPaused(),
      songCompleted: this.songCompleted,
      difficulty: this.difficulty,
      timingPreset: this.timingPreset,
      roles: this.roles,
      stats: this.stats,
      lastFlub: this.activeFlub?.kind ?? null,
      lastFlubAgeSec: this.activeFlub?.ageSec ?? null,
    }
  }

  // Route live human drum or monophonic synth note-on events into the Dash simulation
  handlePerformanceEvent(event: PerformanceEvent): void {
    if (event.kind !== 'note-on') {
      return
    }
    if (event.instrument === 'drums' && event.voice && this.roles.drums === 'human') {
      this.handleDrumInput({
        voice: event.voice,
        localBeat: this.transport.getRawBeat(event.audioTimeSec),
      })
    } else if (
      event.instrument !== 'drums' &&
      event.midiNote !== undefined &&
      this.roles.melody === 'human'
    ) {
      this.handleMelodyInput({
        midiNote: event.midiNote,
        localBeat: this.transport.getRawBeat(event.audioTimeSec),
      })
    }
  }

  // Advance timers, fire AI-controlled roles on beat, sweep misses, and handle phrase boundaries
  step(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.clockSec += dt

    for (const [kind, action] of this.actions) {
      action.ageSec += dt
      if (action.ageSec >= action.durationSec) {
        this.actions.delete(kind)
      }
    }

    if (this.activeFlub) {
      this.activeFlub.ageSec += dt
      if (this.activeFlub.ageSec >= this.activeFlub.durationSec) {
        this.activeFlub = null
      }
    }

    if (this.builderPose.placeAgeSec < this.builderPose.placeDurationSec) {
      this.builderPose = {
        ...this.builderPose,
        placeAgeSec: Math.min(
          this.builderPose.placeDurationSec,
          this.builderPose.placeAgeSec + dt,
        ),
      }
    }

    for (const sb of this.springboards) {
      sb.ageSec += dt
    }
    for (const enc of this.encounters) {
      if (enc.status === 'cleared') {
        enc.clearedAgeSec += dt
      }
    }

    if (!this.transport.isRunning() || this.songCompleted) {
      return
    }

    const localBeat = this.getLocalBeat()
    const bpm = this.transport.getBpm()
    const windowBeats = msToBeats(TIMING_WINDOW_PRESETS[this.timingPreset].goodMs, bpm)

    // Auto-play melody for AI Builder Wamdag right on each outline's beat
    if (this.roles.melody === 'ai') {
      for (const outline of this.outlines) {
        if (outline.status === 'upcoming' && localBeat >= outline.beat) {
          this.handleMelodyInput({ midiNote: outline.midiNote, localBeat: outline.beat })
          this.callbacks.onAiMelodyNote?.({
            midiNote: outline.midiNote,
            durationSec: Math.max(0.12, (outline.durationBeats * 60) / bpm),
            velocity: 0.82,
          })
        }
      }
    }

    // Auto-play drums for AI Runner Wamdag right on each encounter's beat
    if (this.roles.drums === 'ai') {
      for (const enc of this.encounters) {
        if (enc.status === 'upcoming' && localBeat >= enc.beat) {
          this.handleDrumInput({ voice: enc.voice, localBeat: enc.beat })
          this.callbacks.onAiDrumHit?.({ voice: enc.voice, velocity: 0.86 })
        }
      }
    }

    // Sweep missed melody outlines past the late timing window
    for (const outline of this.outlines) {
      if (outline.status === 'upcoming' && localBeat > outline.beat + windowBeats) {
        outline.status = 'missed'
        this.recordMelodyFlub('missed-outline')
        if (this.difficulty === 'hardcore') {
          return
        }
      }
    }

    // Sweep missed drum encounters past the late timing window
    for (const enc of this.encounters) {
      if (enc.status === 'upcoming' && localBeat > enc.beat + windowBeats) {
        enc.status = 'missed'
        this.recordDrumMiss(flubForEncounter(enc.kind))
        if (this.difficulty === 'hardcore') {
          return
        }
      }
    }

    // Advance or retry when the Runner reaches the end of the current section
    const section = this.getSection()
    if (localBeat >= section.totalBeats) {
      this.finishCurrentSection()
    }
  }

  // Place a springboard at (runnerX, noteY) on every melody note and evaluate against outlines
  private handleMelodyInput({
    midiNote,
    localBeat,
  }: {
    readonly midiNote: number
    readonly localBeat: number
  }): void {
    const noteY = pitchToDashY({
      midiNote,
      minMidi: this.pitchRange.minMidi,
      maxMidi: this.pitchRange.maxMidi,
    })
    const label = midiNoteToLabel(midiNote)

    if (!this.transport.isRunning() || this.songCompleted) {
      this.spawnSpringboard({ beat: localBeat, midiNote, label, y: noteY, status: 'extra' })
      return
    }

    const bpm = this.transport.getBpm()
    const windowBeats = msToBeats(TIMING_WINDOW_PRESETS[this.timingPreset].goodMs, bpm)

    // Find the closest upcoming outline inside the timing window
    let bestOutline: DashOutlineTarget | null = null
    let bestDist = Infinity
    for (const outline of this.outlines) {
      if (outline.status !== 'upcoming') {
        continue
      }
      const dist = Math.abs(localBeat - outline.beat)
      if (dist <= windowBeats && dist < bestDist) {
        bestDist = dist
        bestOutline = outline
      }
    }

    if (bestOutline) {
      if (midiNote === bestOutline.midiNote) {
        // Exact pitch on-beat: snap cleanly onto the dashed outline under Runner's feet
        bestOutline.status = 'hit'
        this.spawnSpringboard({
          beat: bestOutline.beat,
          midiNote,
          label,
          y: bestOutline.y,
          status: 'matched',
        })
        this.triggerRunnerAction('spring', 0.28)
        const nextStreak = this.stats.streak + 1
        this.stats = {
          ...this.stats,
          melodyHits: this.stats.melodyHits + 1,
          streak: nextStreak,
          bestStreak: Math.max(this.stats.bestStreak, nextStreak),
        }
        return
      } else if (midiNote > bestOutline.midiNote) {
        // Too high: springboard appears above Runner's Y -> Runner crashes into it
        bestOutline.status = 'flubbed'
        this.spawnSpringboard({
          beat: localBeat,
          midiNote,
          label,
          y: noteY,
          status: 'too-high',
        })
        this.recordMelodyFlub('crash-block')
        return
      } else {
        // Too low: springboard appears below Runner's platform -> Runner fails to jump
        bestOutline.status = 'flubbed'
        this.spawnSpringboard({
          beat: localBeat,
          midiNote,
          label,
          y: noteY,
          status: 'too-low',
        })
        this.recordMelodyFlub('missed-jump')
        return
      }
    }

    // Errant off-beat note: spawns at (runnerX, noteY) and disrupts the Runner's path
    const runnerY = this.getRunnerY(localBeat)
    this.spawnSpringboard({
      beat: localBeat,
      midiNote,
      label,
      y: noteY,
      status: 'extra',
    })
    const flubKind: DashFlubKind = noteY >= runnerY - 0.15 ? 'crash-block' : 'missed-jump'
    this.recordMelodyFlub(flubKind)
  }

  private handleDrumInput({
    voice,
    localBeat,
  }: {
    readonly voice: DrumVoice
    readonly localBeat: number
  }): void {
    const kind = dashEncounterForVoice(voice)
    if (!kind) {
      return
    }
    this.triggerRunnerAction(actionForEncounter(kind), kind === 'falling' ? 0.36 : 0.28)

    if (!this.transport.isRunning() || this.songCompleted) {
      return
    }

    const bpm = this.transport.getBpm()
    const windowBeats = msToBeats(TIMING_WINDOW_PRESETS[this.timingPreset].goodMs, bpm)

    let best: DashDrumEncounter | null = null
    let bestDist = Infinity
    for (const enc of this.encounters) {
      if (enc.status !== 'upcoming' || enc.kind !== kind) {
        continue
      }
      const dist = Math.abs(localBeat - enc.beat)
      if (dist <= windowBeats && dist < bestDist) {
        bestDist = dist
        best = enc
      }
    }

    if (best) {
      best.status = 'cleared'
      best.clearedAgeSec = 0
      const nextStreak = this.stats.streak + 1
      this.stats = {
        ...this.stats,
        drumHits: this.stats.drumHits + 1,
        streak: nextStreak,
        bestStreak: Math.max(this.stats.bestStreak, nextStreak),
      }
    }
  }

  private spawnSpringboard(params: {
    readonly beat: number
    readonly midiNote: number
    readonly label: string
    readonly y: number
    readonly status: SpringboardStatus
  }): void {
    this.springboards.push({
      id: this.nextSpringboardId++,
      beat: params.beat,
      midiNote: params.midiNote,
      label: params.label,
      y: params.y,
      status: params.status,
      ageSec: 0,
    })
    this.builderPose = {
      targetBeat: params.beat,
      targetY: params.y,
      placeAgeSec: 0,
      placeDurationSec: PLACE_ANIM_DURATION_SEC,
      lastStatus: params.status,
    }
  }

  private triggerRunnerAction(kind: DashRunnerActionKind, durationSec: number): void {
    this.actions.set(kind, { kind, ageSec: 0, durationSec })
  }

  private recordMelodyFlub(kind: DashFlubKind): void {
    this.stats = {
      ...this.stats,
      melodyFlubs: this.stats.melodyFlubs + 1,
      streak: 0,
    }
    this.onFlub(kind)
  }

  private recordDrumMiss(kind: DashFlubKind): void {
    this.stats = {
      ...this.stats,
      drumMisses: this.stats.drumMisses + 1,
      streak: 0,
    }
    this.onFlub(kind)
  }

  private onFlub(kind: DashFlubKind): void {
    this.activeFlub = { kind, ageSec: 0, durationSec: FLUB_ANIM_DURATION_SEC }
    if (this.difficulty === 'hardcore') {
      this.restartPhraseOnHardcoreFlub(kind)
    }
  }

  private restartPhraseOnHardcoreFlub(kind: DashFlubKind): void {
    this.stats = {
      ...this.stats,
      attempts: this.stats.attempts + 1,
    }
    this.loadSection(this.sectionIndex)
    this.activeFlub = { kind, ageSec: 0, durationSec: FLUB_ANIM_DURATION_SEC }
    this.transport.startAtBeat({
      audioTimeSec: this.clock.now().audioTimeSec + 0.04,
      beat: -HARDCORE_RETRY_COUNT_IN_BEATS,
    })
    this.callbacks.onPhraseRestart?.(kind)
  }

  private finishCurrentSection(): void {
    const totalMelody = this.outlines.length
    const melodyHits = this.outlines.filter((o) => o.status === 'hit').length
    const totalDrums = this.encounters.length
    const drumHits = this.encounters.filter((e) => e.status === 'cleared').length
    const total = totalMelody + totalDrums
    const accuracy = total > 0 ? (melodyHits + drumHits) / total : 1

    const passed = this.difficulty === 'hardcore' || accuracy >= 0.7
    if (!passed && this.difficulty === 'learn') {
      // Learn mode: repeat the phrase and step tempo down via shared adaptive mastery helpers
      this.sectionFailures += 1
      if (this.sectionFailures >= 2) {
        this.tempoScale = stepTempoScaleDown({ currentScale: this.tempoScale })
      }
      const nextBpm = computeEffectiveBpm({
        targetBpm: this.song.project.bpm,
        tempoScale: this.tempoScale,
      })
      this.transport.setBpm(nextBpm, this.clock.now().audioTimeSec)
      this.stats = { ...this.stats, attempts: this.stats.attempts + 1 }
      this.loadSection(this.sectionIndex)
      this.transport.startAtBeat({
        audioTimeSec: this.clock.now().audioTimeSec + 0.04,
        beat: -HARDCORE_RETRY_COUNT_IN_BEATS,
      })
      return
    }

    // Passed: recover tempo scale in learn mode or advance to next section
    this.sectionFailures = 0
    if (this.tempoScale < 1) {
      this.tempoScale = stepTempoScaleUp({ currentScale: this.tempoScale })
      const nextBpm = computeEffectiveBpm({
        targetBpm: this.song.project.bpm,
        tempoScale: this.tempoScale,
      })
      this.transport.setBpm(nextBpm, this.clock.now().audioTimeSec)
      this.loadSection(this.sectionIndex)
      this.transport.startAtBeat({
        audioTimeSec: this.clock.now().audioTimeSec + 0.04,
        beat: -HARDCORE_RETRY_COUNT_IN_BEATS,
      })
      return
    }

    const nextIndex = this.sectionIndex + 1
    if (nextIndex >= this.song.sections.length) {
      this.songCompleted = true
      this.transport.stop()
      this.callbacks.onSectionComplete?.({
        sectionIndex: this.sectionIndex,
        songCompleted: true,
      })
      return
    }

    this.callbacks.onSectionComplete?.({
      sectionIndex: this.sectionIndex,
      songCompleted: false,
    })
    this.loadSection(nextIndex)
    this.transport.startAtBeat({
      audioTimeSec: this.clock.now().audioTimeSec + 0.04,
      beat: -HARDCORE_RETRY_COUNT_IN_BEATS,
    })
  }

  private loadSection(index: number): void {
    const clampedIndex = Math.max(0, Math.min(this.song.sections.length - 1, index))
    this.sectionIndex = clampedIndex
    const section = this.getSection()
    const geometry = buildDashSectionGeometry({
      section,
      sectionIndex: clampedIndex,
      pitchRange: this.pitchRange,
    })
    this.outlines = geometry.outlines
    this.encounters = geometry.encounters
    this.hazards = geometry.hazards

    this.springboards = []
    this.actions.clear()
    this.activeFlub = null
    const firstY = this.outlines[0]?.y ?? DASH_MIN_Y + 0.5
    this.builderPose = {
      targetBeat: this.outlines[0]?.beat ?? 0,
      targetY: firstY,
      placeAgeSec: PLACE_ANIM_DURATION_SEC,
      placeDurationSec: PLACE_ANIM_DURATION_SEC,
      lastStatus: null,
    }
  }
}
