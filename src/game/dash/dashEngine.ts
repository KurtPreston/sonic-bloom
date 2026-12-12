import {
  BeatTransport,
  TIMING_WINDOW_PRESETS,
  msToBeats,
  type AudioClock,
  type DifficultyMode,
  type DrumVoice,
  type PerformanceEvent,
  type TimingPresetId,
} from '../../music-core'
import type { DashEligibleSong, DashSectionSlice } from '../../song'
import type {
  DashAudioCallbacks,
  DashBuilderPose,
  DashDrumEncounter,
  DashDrumEncounterKind,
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

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

// Vertical world bounds (in Three.js Y units) for melody pitch mapping
export const DASH_MIN_Y = 0.85
export const DASH_MAX_Y = 3.35
export const DASH_CEILING_MARGIN = 1.35
export const DASH_FLOOR_MARGIN = 0.75

const LEARN_TEMPO_STEPS = [1, 0.85, 0.75] as const
const COUNT_IN_BEATS = 4
const HARDCORE_RETRY_COUNT_IN_BEATS = 2
const PLACE_ANIM_DURATION_SEC = 0.32
const FLUB_ANIM_DURATION_SEC = 0.65

// Format MIDI pitch (e.g. 60 -> "C4") for dashed springboard outline labels
export function midiNoteToLabel(midiNote: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midiNote)))
  const name = NOTE_NAMES[clamped % 12]
  const octave = Math.floor(clamped / 12) - 1
  return `${name}${octave}`
}

// Compute a comfortable [minMidi, maxMidi] range across a song's melody notes
export function computeDashPitchRange(
  melodyNotes: readonly { readonly midiNote: number }[],
): { readonly minMidi: number; readonly maxMidi: number } {
  if (melodyNotes.length === 0) {
    return { minMidi: 60, maxMidi: 72 }
  }
  let minMidi = Infinity
  let maxMidi = -Infinity
  for (const note of melodyNotes) {
    if (note.midiNote < minMidi) {
      minMidi = note.midiNote
    }
    if (note.midiNote > maxMidi) {
      maxMidi = note.midiNote
    }
  }
  if (maxMidi - minMidi < 7) {
    const mid = (minMidi + maxMidi) / 2
    minMidi = Math.floor(mid - 3.5)
    maxMidi = Math.ceil(mid + 3.5)
  }
  return { minMidi, maxMidi }
}

// Map a MIDI pitch linearly into Dash world elevation Y
export function pitchToDashY({
  midiNote,
  minMidi,
  maxMidi,
}: {
  readonly midiNote: number
  readonly minMidi: number
  readonly maxMidi: number
}): number {
  const span = Math.max(1, maxMidi - minMidi)
  const norm = (midiNote - minMidi) / span
  return DASH_MIN_Y + norm * (DASH_MAX_Y - DASH_MIN_Y)
}

// Map a Dash drum voice to its obstacle encounter kind (kick=wall, snare=nasty, hat=falling)
export function dashEncounterForVoice(voice: DrumVoice): DashDrumEncounterKind | null {
  if (voice === 'kick') {
    return 'wall'
  } else if (voice === 'snare') {
    return 'nasty'
  } else if (voice === 'hihat-closed' || voice === 'hihat-open') {
    return 'falling'
  }
  return null
}

function actionForEncounter(kind: DashDrumEncounterKind): DashRunnerActionKind {
  if (kind === 'wall') {
    return 'kick'
  } else if (kind === 'nasty') {
    return 'smash'
  }
  return 'hardhat'
}

function flubForEncounter(kind: DashDrumEncounterKind): DashFlubKind {
  if (kind === 'wall') {
    return 'wall-bonk'
  } else if (kind === 'nasty') {
    return 'nasty-bonk'
  }
  return 'head-bonk'
}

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

// Sample the beat-locked Runner elevation Y along parabolic springboard arcs between outlines
export function sampleDashRunnerY({
  localBeat,
  outlines,
}: {
  readonly localBeat: number
  readonly outlines: readonly DashOutlineTarget[]
}): number {
  if (outlines.length === 0) {
    return DASH_MIN_Y + 0.5
  }
  const first = outlines[0]
  if (localBeat <= first.beat) {
    return first.y
  }
  const last = outlines[outlines.length - 1]
  if (localBeat >= last.beat) {
    return last.y
  }

  for (let i = 0; i < outlines.length - 1; i += 1) {
    const a = outlines[i]
    const b = outlines[i + 1]
    if (localBeat >= a.beat && localBeat <= b.beat) {
      const span = Math.max(0.05, b.beat - a.beat)
      const t = (localBeat - a.beat) / span
      const linearY = a.y + (b.y - a.y) * t
      const arcHeight = Math.min(0.95, 0.35 + span * 0.22)
      return linearY + 4 * t * (1 - t) * arcHeight
    }
  }
  return last.y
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
  private tempoStepIndex = 0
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
      this.tempoStepIndex = 0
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
    this.tempoStepIndex = 0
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
      // Learn mode: repeat the phrase and step tempo down after 2 consecutive failures
      this.sectionFailures += 1
      if (this.sectionFailures >= 2 && this.tempoStepIndex < LEARN_TEMPO_STEPS.length - 1) {
        this.tempoStepIndex += 1
      }
      const nextBpm = Math.round(this.song.project.bpm * LEARN_TEMPO_STEPS[this.tempoStepIndex])
      this.transport.setBpm(nextBpm, this.clock.now().audioTimeSec)
      this.stats = { ...this.stats, attempts: this.stats.attempts + 1 }
      this.loadSection(this.sectionIndex)
      this.transport.startAtBeat({
        audioTimeSec: this.clock.now().audioTimeSec + 0.04,
        beat: -HARDCORE_RETRY_COUNT_IN_BEATS,
      })
      return
    }

    // Passed: recover tempo step in learn mode or advance to next section
    this.sectionFailures = 0
    if (this.tempoStepIndex > 0) {
      this.tempoStepIndex -= 1
      const nextBpm = Math.round(this.song.project.bpm * LEARN_TEMPO_STEPS[this.tempoStepIndex])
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

    this.outlines = section.melodyEvents.map((ev) => ({
      id: ev.id,
      beat: ev.beat,
      durationBeats: ev.durationBeats,
      midiNote: ev.midiNote,
      label: midiNoteToLabel(ev.midiNote),
      y: pitchToDashY({
        midiNote: ev.midiNote,
        minMidi: this.pitchRange.minMidi,
        maxMidi: this.pitchRange.maxMidi,
      }),
      status: 'upcoming',
    }))

    this.encounters = []
    for (const ev of section.drumEvents) {
      const kind = dashEncounterForVoice(ev.voice)
      if (!kind) {
        continue
      }
      this.encounters.push({
        id: ev.id,
        beat: ev.beat,
        voice: ev.voice,
        kind,
        y: sampleDashRunnerY({ localBeat: ev.beat, outlines: this.outlines }),
        status: 'upcoming',
        clearedAgeSec: 0,
      })
    }

    // Build hazard corridor slices (floor spikes/pits + ceiling spikes hugging the safe arc)
    this.hazards = []
    const stepBeats = 1
    for (let beat = 0; beat < section.totalBeats; beat += stepBeats) {
      const sampleY = sampleDashRunnerY({
        localBeat: beat + stepBeats * 0.5,
        outlines: this.outlines,
      })
      this.hazards.push({
        id: `hz-${clampedIndex}-${beat}`,
        startBeat: beat,
        endBeat: Math.min(section.totalBeats, beat + stepBeats),
        floorY: Math.max(0.05, sampleY - DASH_FLOOR_MARGIN),
        ceilingY: sampleY + DASH_CEILING_MARGIN,
      })
    }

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
