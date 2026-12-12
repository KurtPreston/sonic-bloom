import {
  DEFAULT_CHORD_ROLL_MS,
  PolyphonicChordJudge,
  TIMING_WINDOW_PRESETS,
  computeEffectiveBpm,
  groupNotesIntoChordClusters,
  msToBeats,
  stepTempoScaleDown,
  stepTempoScaleUp,
  type ChordClusterTarget,
  type DifficultyMode,
  type ExpectedPitchedNote,
  type SongChart,
  type SongSection,
  type TimingWindowsMs,
} from '../../music-core'
import {
  buildChunkSteps,
  buildSectionPlan,
  findPlayerStream,
  type PracticeStep,
} from './practiceSteps'
import type {
  ActiveHand,
  HandLock,
  SheetMusicAdaptiveConfig,
  SheetMusicAttemptOutcome,
  SheetMusicClusterState,
  SheetMusicNoteResult,
  SheetMusicSessionOptions,
  SheetMusicSnapshot,
} from './types'

interface Attempt {
  readonly startBeat: number
  readonly lengthBeats: number
  readonly bpm: number
  readonly clusters: readonly ChordClusterTarget[]
  readonly judge: PolyphonicChordJudge
  readonly hit: Set<string>
  readonly missed: Set<string>
  readonly partial: Map<string, readonly number[]>
  extraNotes: number
}

const EPSILON = 1e-6

// Headless polyphonic Sheet Music practice session with 3-axis adaptive mastery
export class SheetMusicSession {
  private readonly chart: SongChart
  private readonly instrumentId?: string
  private readonly windows: TimingWindowsMs
  private chordRollMs: number
  private adaptive: SheetMusicAdaptiveConfig
  private difficulty: DifficultyMode = 'learn'
  private adaptiveEnabled = true
  private handLock: HandLock | null = null
  private tempoOverrideBpm: number | null = null
  private readonly sectionIndexes: number[]

  private cursor = 0
  private plan: PracticeStep[] = []
  private planIndex = 0
  private chunkSteps: PracticeStep[] | null = null
  private chunkIndex = 0
  private failStreak = 0
  private tempoScale = 1
  private attemptNumber = 1
  private clockBeat = 0
  private complete = false
  private attempt!: Attempt

  constructor({
    chart,
    adaptive,
    difficulty = 'learn',
    windows = TIMING_WINDOW_PRESETS.generous,
    chordRollMs = DEFAULT_CHORD_ROLL_MS,
    instrumentId,
    sectionIndex = 0,
  }: SheetMusicSessionOptions) {
    this.chart = chart
    this.instrumentId = instrumentId
    this.windows = windows
    this.chordRollMs = chordRollMs
    this.difficulty = difficulty
    this.adaptiveEnabled = difficulty === 'learn'
    this.adaptive = {
      enablePartIsolation: true,
      enablePhraseChunking: true,
      enableTempoScaling: true,
      ...adaptive,
    }
    this.sectionIndexes = chart.sections
      .filter((section) => findPlayerStream({ section, instrumentId }))
      .map((section) => section.index)
    if (this.sectionIndexes.length === 0) {
      throw new Error('SheetMusicSession requires a section with a player pitched stream')
    }
    const start = this.sectionIndexes.indexOf(sectionIndex)
    this.cursor = Math.max(0, start)
    this.enterSection(0)
  }

  // ---- Manual practice overrides ----

  setHandLock(lock: HandLock | null): void {
    this.handLock = lock
    this.enterSection(this.clockBeat)
  }

  // Jump to a chart section by its index; returns false when it has no playable stream
  jumpToSection(sectionIndex: number): boolean {
    const target = this.sectionIndexes.indexOf(sectionIndex)
    if (target < 0) {
      return false
    }
    this.cursor = target
    this.complete = false
    this.enterSection(this.clockBeat)
    return true
  }

  getDifficulty(): DifficultyMode {
    return this.difficulty
  }

  // Switch between shared learn (adaptive) and hardcore (instant phrase restart on miss) difficulty
  setDifficulty(difficulty: DifficultyMode): void {
    this.difficulty = difficulty
    this.adaptiveEnabled = difficulty === 'learn'
    this.tempoScale = 1
    this.enterSection(this.clockBeat)
  }

  // Toggle all adaptive scaffolding (hand ladder, phrase chunks, tempo scaling)
  setAdaptiveEnabled(enabled: boolean): void {
    this.adaptiveEnabled = enabled
    this.difficulty = enabled ? 'learn' : 'hardcore'
    this.tempoScale = 1
    this.enterSection(this.clockBeat)
  }

  setTempoOverride(bpm: number | null): void {
    this.tempoOverrideBpm = bpm !== null && bpm > 0 ? bpm : null
    this.startAttempt(this.clockBeat)
  }

  setChordRollMs(chordRollMs: number): void {
    this.chordRollMs = Math.max(0, chordRollMs)
    this.attempt.judge.setChordRollMs(this.chordRollMs)
  }

  // ---- Runtime ----

  // Feed a performed MIDI note-on at an absolute beat position
  noteOn({
    midiNote,
    rawBeat,
  }: {
    readonly midiNote: number
    readonly rawBeat: number
  }): SheetMusicNoteResult {
    this.advance(rawBeat)
    if (this.complete) {
      return null
    }
    const attempt = this.attempt
    const localBeat = rawBeat - attempt.startBeat
    const earlyLimit = msToBeats(this.windows.goodMs, attempt.bpm)
    if (localBeat < -earlyLimit) {
      return null
    }

    // Judge in attempt-local beats; hits matched to a following loop count as stray notes
    const result = attempt.judge.evaluateNoteOn({ midiNote, rawBeat: localBeat, bpm: attempt.bpm })
    if (result.grade === 'extra' || result.loopIteration !== 0 || !result.clusterId) {
      attempt.extraNotes += 1
    } else if (result.grade === 'pending') {
      attempt.partial.set(result.clusterId, result.matchedNotes)
    } else if (result.grade === 'perfect' || result.grade === 'good') {
      attempt.hit.add(result.clusterId)
      attempt.partial.delete(result.clusterId)
    }
    return result
  }

  // Advance the beat clock, sweeping misses and finishing attempts; returns outcomes finished by this call
  advance(rawBeat: number): SheetMusicAttemptOutcome[] {
    const outcomes: SheetMusicAttemptOutcome[] = []
    this.clockBeat = Math.max(this.clockBeat, rawBeat)
    while (!this.complete) {
      const attempt = this.attempt
      const localBeat = this.clockBeat - attempt.startBeat
      if (localBeat < attempt.lengthBeats - EPSILON) {
        const missedNow = this.sweepMisses(localBeat)
        if (missedNow && this.difficulty === 'hardcore') {
          outcomes.push(this.restartAttemptOnHardcoreMiss())
        }
        break
      }
      this.sweepMisses(attempt.lengthBeats)
      outcomes.push(this.finishAttempt())
    }
    return outcomes
  }

  getSnapshot(): SheetMusicSnapshot {
    const step = this.currentStep()
    const attempt = this.attempt
    const localBeat = this.clockBeat - attempt.startBeat
    const goodBeats = msToBeats(this.windows.goodMs, attempt.bpm)
    const clusters = attempt.clusters.map((cluster): SheetMusicClusterState => {
      const matchedNotes = attempt.partial.get(cluster.id) ?? []
      let status: SheetMusicClusterState['status'] = 'pending'
      if (attempt.hit.has(cluster.id)) {
        status = 'hit'
      } else if (attempt.missed.has(cluster.id)) {
        status = 'missed'
      } else if (localBeat >= cluster.beat - goodBeats || matchedNotes.length > 0) {
        status = 'active'
      }
      return { cluster, status, matchedNotes }
    })
    const pick = (status: SheetMusicClusterState['status']): ChordClusterTarget[] =>
      clusters.filter((c) => c.status === status).map((c) => c.cluster)

    const total = attempt.clusters.length
    const activeParts = step.activeParts ?? []
    return {
      complete: this.complete,
      sectionIndex: step.section.index,
      sectionId: step.section.id,
      sectionTitle: step.section.title,
      stepLabel: step.label,
      stepIndex: this.chunkSteps ? this.chunkIndex : this.planIndex,
      totalSteps: this.chunkSteps ? this.chunkSteps.length : this.plan.length,
      activeHand: this.toActiveHand(step),
      activeParts,
      handLock: this.handLock,
      chunk: step.chunk,
      difficulty: this.difficulty,
      adaptiveEnabled: this.adaptiveEnabled,
      attemptNumber: this.attemptNumber,
      attemptStartBeat: attempt.startBeat,
      attemptEndBeat: attempt.startBeat + attempt.lengthBeats,
      localBeat,
      targetBpm: this.chart.defaultBpm,
      effectiveBpm: attempt.bpm,
      tempoScale: this.tempoScale,
      tempoOverrideBpm: this.tempoOverrideBpm,
      clusters,
      activeClusters: pick('active'),
      pendingClusters: pick('pending'),
      hitClusters: pick('hit'),
      missedClusters: pick('missed'),
      accuracy: total === 0 ? 1 : attempt.hit.size / total,
      requiredAccuracy: step.section.passThreshold,
      extraNotes: attempt.extraNotes,
      backingNotes: this.backingNotesFor(step),
    }
  }

  // ---- Internals ----

  private currentSection(): SongSection {
    return this.chart.sections.find((s) => s.index === this.sectionIndexes[this.cursor])!
  }

  private currentStep(): PracticeStep {
    return this.chunkSteps ? this.chunkSteps[this.chunkIndex] : this.plan[this.planIndex]
  }

  private toActiveHand(step: PracticeStep): ActiveHand {
    const parts = step.activeParts
    if (parts?.length === 1 && (parts[0] === 'left' || parts[0] === 'right')) {
      return parts[0]
    }
    return 'both'
  }

  private partIsolationOn(): boolean {
    return this.adaptiveEnabled && this.adaptive.enablePartIsolation !== false
  }

  private tempoScalingOn(): boolean {
    return this.adaptiveEnabled && this.adaptive.enableTempoScaling === true
  }

  private chunkingOn(): boolean {
    return this.adaptiveEnabled && this.adaptive.enablePhraseChunking === true
  }

  // Reset per-section state and begin the first step at startBeat
  private enterSection(startBeat: number): void {
    this.plan = buildSectionPlan({
      section: this.currentSection(),
      instrumentId: this.instrumentId,
      handLock: this.handLock,
      partIsolation: this.partIsolationOn(),
    })
    this.planIndex = 0
    this.chunkSteps = null
    this.chunkIndex = 0
    this.failStreak = 0
    this.attemptNumber = 1
    this.startAttempt(startBeat)
  }

  private effectiveBpm(): number {
    if (this.tempoOverrideBpm !== null) {
      return this.tempoOverrideBpm
    }
    return computeEffectiveBpm({
      targetBpm: this.chart.defaultBpm,
      tempoScale: this.tempoScalingOn() ? this.tempoScale : 1,
      minBpm: this.adaptive.tempoConfig?.minBpm,
    })
  }

  private startAttempt(startBeat: number): void {
    const step = this.currentStep()
    const bpm = this.effectiveBpm()
    const stream = findPlayerStream({ section: step.section, instrumentId: this.instrumentId })
    const clusters = groupNotesIntoChordClusters({
      notes: stream?.pitched ?? [],
      activeParts: step.activeParts ?? undefined,
      idPrefix: `${step.section.id}-chord`,
    })

    // Leave a whole-beat tail after the section so the final cluster's window can close
    const tailBeats = Math.max(1, Math.ceil(msToBeats(this.windows.goodMs, bpm)))
    const lengthBeats = step.section.totalBeats + tailBeats
    this.attempt = {
      startBeat,
      lengthBeats,
      bpm,
      clusters,
      judge: new PolyphonicChordJudge({
        clusters,
        loopBeats: lengthBeats,
        windows: this.windows,
        chordRollMs: this.chordRollMs,
      }),
      hit: new Set(),
      missed: new Set(),
      partial: new Map(),
      extraNotes: 0,
    }
  }

  private sweepMisses(localBeat: number): boolean {
    if (localBeat < 0) {
      return false
    }
    const attempt = this.attempt
    let missedAny = false
    for (const miss of attempt.judge.collectMisses(localBeat, attempt.bpm)) {
      if (miss.clusterId && miss.loopIteration === 0) {
        attempt.missed.add(miss.clusterId)
        attempt.partial.delete(miss.clusterId)
        missedAny = true
      }
    }
    return missedAny
  }

  // Hardcore difficulty: immediately restart the current phrase from the beginning on any miss
  private restartAttemptOnHardcoreMiss(): SheetMusicAttemptOutcome {
    const attempt = this.attempt
    const step = this.currentStep()
    const total = attempt.clusters.length
    const hits = attempt.hit.size
    const outcome: SheetMusicAttemptOutcome = {
      passed: false,
      sectionIndex: step.section.index,
      stepLabel: step.label,
      attemptNumber: this.attemptNumber,
      hits,
      total,
      accuracy: total === 0 ? 1 : hits / total,
      requiredAccuracy: step.section.passThreshold,
      extraNotes: attempt.extraNotes,
      effectiveBpm: attempt.bpm,
      tempoScaleAfter: this.tempoScale,
      transition: 'retry',
    }
    this.attemptNumber += 1
    this.startAttempt(this.clockBeat)
    return outcome
  }

  private finishAttempt(): SheetMusicAttemptOutcome {
    const attempt = this.attempt
    const step = this.currentStep()
    const total = attempt.clusters.length
    const hits = attempt.hit.size
    const accuracy = total === 0 ? 1 : hits / total
    const passed = accuracy >= step.section.passThreshold
    const nextStart = attempt.startBeat + attempt.lengthBeats
    const base = {
      passed,
      sectionIndex: step.section.index,
      stepLabel: step.label,
      attemptNumber: this.attemptNumber,
      hits,
      total,
      accuracy,
      requiredAccuracy: step.section.passThreshold,
      extraNotes: attempt.extraNotes,
      effectiveBpm: attempt.bpm,
    }

    const transition = passed ? this.onPass(nextStart) : this.onFail(nextStart)
    return { ...base, tempoScaleAfter: this.tempoScale, transition }
  }

  private onFail(nextStart: number): SheetMusicAttemptOutcome['transition'] {
    this.failStreak += 1
    this.attemptNumber += 1

    // Tempo axis: slow down after repeated failure
    const tempoThreshold = Math.max(1, this.adaptive.tempoFailThreshold ?? 1)
    if (this.tempoScalingOn() && this.failStreak >= tempoThreshold) {
      this.tempoScale = stepTempoScaleDown({
        currentScale: this.tempoScale,
        config: this.adaptive.tempoConfig,
      })
    }

    // Chunk axis: split a multi-measure step into shorter phrases
    const chunkThreshold = Math.max(1, this.adaptive.chunkFailThreshold ?? 2)
    if (!this.chunkSteps && this.chunkingOn() && this.failStreak >= chunkThreshold) {
      const chunks = buildChunkSteps({
        step: this.currentStep(),
        chunkMeasures: this.adaptive.chunkMeasures ?? 1,
        beatsPerMeasure: this.chart.beatsPerMeasure,
      })
      if (chunks.length > 0) {
        this.chunkSteps = chunks
        this.chunkIndex = 0
        this.failStreak = 0
        this.attemptNumber = 1
        this.startAttempt(nextStart)
        return 'chunking'
      }
    }
    this.startAttempt(nextStart)
    return 'retry'
  }

  private onPass(nextStart: number): SheetMusicAttemptOutcome['transition'] {
    this.failStreak = 0
    this.attemptNumber = 1

    // Tempo axis: ramp back toward the target BPM
    if (this.tempoScalingOn() && this.tempoScale < 1) {
      this.tempoScale = stepTempoScaleUp({
        currentScale: this.tempoScale,
        config: this.adaptive.tempoConfig,
      })
    }

    if (this.chunkSteps) {
      if (this.chunkIndex + 1 < this.chunkSteps.length) {
        this.chunkIndex += 1
        this.startAttempt(nextStart)
        return 'next-chunk'
      }
      // Weave the chunks back into the full parent step
      this.chunkSteps = null
      this.chunkIndex = 0
      this.startAttempt(nextStart)
      return 'weave-back'
    }
    if (this.planIndex + 1 < this.plan.length) {
      this.planIndex += 1
      this.startAttempt(nextStart)
      return 'next-step'
    }
    if (this.cursor + 1 < this.sectionIndexes.length) {
      this.cursor += 1
      this.enterSection(nextStart)
      return 'next-section'
    }
    this.complete = true
    return 'complete'
  }

  private backingNotesFor(step: PracticeStep): ExpectedPitchedNote[] {
    if (!step.activeParts) {
      return []
    }
    const active = new Set(step.activeParts)
    const stream = findPlayerStream({ section: step.section, instrumentId: this.instrumentId })
    return (stream?.pitched ?? []).filter(
      (note) => note.role !== 'boss' && (!note.part || !active.has(note.part)),
    )
  }
}

export function createSheetMusicSession(options: SheetMusicSessionOptions): SheetMusicSession {
  return new SheetMusicSession(options)
}
