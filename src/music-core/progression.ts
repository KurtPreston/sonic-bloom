import type { DrumVoice } from './events'
import type { ExpectedDrumNote } from './fixtures'
import {
  TIMING_WINDOW_PRESETS,
  type JudgmentGrade,
  type JudgmentResult,
  type TimingDirection,
  type TimingWindowsMs,
} from './judgment'
import { beatsToMs, msToBeats } from './transport'
import {
  buildPartIsolationLadder,
  buildPhraseChunkLadder,
  computeEffectiveBpm,
  stepTempoScaleDown,
  stepTempoScaleUp,
  type AdaptiveMasteryConfig,
  type IsolationProgress,
  type IsolationStep,
} from './layerIsolation'
import type { CrescendoIntensity, SongChart, SongSection } from './songCharts'

export const DEFAULT_INITIAL_ISOLATION_FAILS = 2
export const DEFAULT_REWEAVE_ISOLATION_FAILS = 4
export const DEFAULT_MIN_BEAT_SPACING = 0.5
const THRASH_SHADOW_THRESHOLD = 3

export interface SectionRun {
  readonly runId: number
  readonly sectionIndex: number
  readonly section: SongSection
  readonly backingDrums: readonly ExpectedDrumNote[]
  readonly isolation: IsolationProgress | null
  readonly tempoScale: number
  readonly recommendedBpm: number
  readonly startBeat: number
  readonly endBeat: number
  readonly attemptNumber: number
  hits: number
  misses: number
  extraHits: number
  shadowedHits: number
  readonly totalExpected: number
}

export type PhraseOutcomeStatus = 'passed' | 'retrying' | 'song-complete'

export type IsolationTransitionKind =
  | 'entered'
  | 'step-advanced'
  | 'weaving-back'
  | 'retrying-step'

export interface SectionOutcome {
  readonly id: number
  readonly status: PhraseOutcomeStatus
  readonly sectionIndex: number
  readonly sectionTitle: string
  readonly sectionMeasures: number
  readonly nextSectionTitle?: string
  readonly nextSectionMeasures?: number
  readonly hits: number
  readonly total: number
  readonly extraHits?: number
  readonly shadowedHits?: number
  readonly accuracyPct: number
  readonly requiredPct: number
  readonly attemptNumber: number
  readonly triggeredAtBeat: number
  readonly isolationTransition?: IsolationTransitionKind
  readonly isolation?: IsolationProgress
  readonly nextIsolation?: IsolationProgress
  readonly tempoScale?: number
  readonly recommendedBpm?: number
}

export interface SectionProgressSnapshot {
  readonly chartId: string
  readonly chartTitle: string
  readonly sectionIndex: number
  readonly totalSections: number
  readonly sectionTitle: string
  readonly sectionMeasures: number
  readonly phraseMeasures: number
  readonly attemptNumber: number
  readonly intensity: CrescendoIntensity
  readonly sectionStartBeat: number
  readonly sectionEndBeat: number
  readonly sectionHits: number
  readonly sectionTotalExpected: number
  readonly passThreshold: number
  readonly completedSections: readonly number[]
  readonly songCompleted: boolean
  readonly lastOutcome: SectionOutcome | null
  readonly isolation: IsolationProgress | null
  readonly tempoScale: number
  readonly recommendedBpm: number
  readonly backoffCount: number
  readonly sections: readonly {
    readonly id: string
    readonly index: number
    readonly title: string
    readonly group?: string
    readonly measures: number
    readonly intensity: CrescendoIntensity
  }[]
}


// Deterministic multi-section judge, Pass/Retry progression, and auto layer-isolation tracker
export class SectionTracker {
  private chart: SongChart
  private windows: TimingWindowsMs
  private readonly initialIsolationFails: number
  private readonly reweaveIsolationFails: number
  private activeRun: SectionRun
  private previousRun: SectionRun | null = null
  // Unmatched hits just before the section ends, judged against the next section once it starts
  private heldHits: { voice: DrumVoice; rawBeat: number }[] = []
  // Last hit beat per voice for the anti-thrashing hit shadow (minBeatSpacing / 2)
  private lastHitBeatByVoice = new Map<DrumVoice, number>()
  private resolvedKeys = new Set<string>()
  private completedSections = new Set<number>()
  private songCompleted = false
  private lastOutcome: SectionOutcome | null = null
  private nextRunId = 1
  private nextOutcomeId = 1

  // Adaptive 3-axis mastery state for the active section (parts, phrase chunks, tempo)
  private adaptiveConfig: AdaptiveMasteryConfig
  private consecutiveFullFails = 0
  private consecutiveStepFails = 0
  private hasWovenBack = false
  private backoffCount = 0
  private tempoScale = 1
  private isolationLadder: readonly IsolationStep[] = []
  private isolationStepIndex: number | null = null
  private chunkLadder: readonly IsolationStep[] = []
  private chunkStepIndex: number | null = null

  constructor({
    chart,
    windows = TIMING_WINDOW_PRESETS.generous,
    initialIsolationFails = DEFAULT_INITIAL_ISOLATION_FAILS,
    reweaveIsolationFails = DEFAULT_REWEAVE_ISOLATION_FAILS,
    adaptiveConfig = {},
  }: {
    chart: SongChart
    windows?: TimingWindowsMs
    initialIsolationFails?: number
    reweaveIsolationFails?: number
    adaptiveConfig?: AdaptiveMasteryConfig
  }) {
    this.chart = chart
    this.windows = windows
    this.initialIsolationFails = Math.max(1, initialIsolationFails)
    this.reweaveIsolationFails = Math.max(1, reweaveIsolationFails)
    this.adaptiveConfig = adaptiveConfig
    this.activeRun = this.createRun({ sectionIndex: 0, startBeat: 0, attemptNumber: 1 })
  }

  // Swap adaptive mastery settings; takes effect from the next attempt
  setAdaptiveConfig(config: AdaptiveMasteryConfig): void {
    this.adaptiveConfig = config
    if (!config.enableTempoScaling) {
      this.tempoScale = 1
    }
  }

  getChart(): SongChart {
    return this.chart
  }

  getActiveRun(): SectionRun {
    return this.activeRun
  }

  getPreviousRun(): SectionRun | null {
    return this.previousRun
  }

  isSongCompleted(): boolean {
    return this.songCompleted
  }

  setChart(chart: SongChart): void {
    this.chart = chart
    this.reset()
  }

  setWindows(windows: TimingWindowsMs): void {
    this.windows = windows
  }

  reset(): void {
    this.resolvedKeys.clear()
    this.completedSections.clear()
    this.songCompleted = false
    this.lastOutcome = null
    this.previousRun = null
    this.heldHits = []
    this.lastHitBeatByVoice.clear()
    this.nextRunId = 1
    this.resetSectionAdaptiveState()
    this.activeRun = this.createRun({ sectionIndex: 0, startBeat: 0, attemptNumber: 1 })
  }

  // Jump directly to a section (e.g. from clicking the progress bar) with fresh beat-0 state
  jumpToSection(sectionIndex: number): void {
    const clamped = Math.max(0, Math.min(this.chart.sections.length - 1, Math.floor(sectionIndex)))
    this.resolvedKeys.clear()
    this.completedSections.clear()
    for (let i = 0; i < clamped; i += 1) {
      this.completedSections.add(i)
    }
    this.songCompleted = false
    this.lastOutcome = null
    this.previousRun = null
    this.heldHits = []
    this.lastHitBeatByVoice.clear()
    this.nextRunId = 1
    this.resetSectionAdaptiveState()
    this.activeRun = this.createRun({ sectionIndex: clamped, startBeat: 0, attemptNumber: 1 })
  }

  // Preview which section (including any upcoming isolation or weave-back step) follows activeRun
  getProjectedNextSection(): SongSection {
    if (this.songCompleted) {
      return this.activeRun.section
    }
    const run = this.activeRun
    const remaining = Math.max(0, run.totalExpected - run.hits - run.misses)
    const maxPossibleAcc =
      run.totalExpected === 0 ? 1 : (run.hits + remaining) / run.totalExpected
    const onTrackToPass = maxPossibleAcc >= run.section.passThreshold

    if (this.isolationStepIndex !== null) {
      if (!onTrackToPass) {
        return run.section
      } else if (this.isolationStepIndex < this.isolationLadder.length - 1) {
        return this.isolationLadder[this.isolationStepIndex + 1].section
      } else {
        return this.chart.sections[run.sectionIndex]
      }
    }

    if (onTrackToPass) {
      if (run.sectionIndex < this.chart.sections.length - 1) {
        return this.chart.sections[run.sectionIndex + 1]
      }
      return run.section
    }

    // Preview entering layer isolation or phrase chunking when this failure reaches backoff threshold
    const threshold = this.getIsolationFailThreshold()
    if (this.consecutiveFullFails + 1 >= threshold) {
      const ladder = this.buildSectionEntryLadder(this.chart.sections[run.sectionIndex])
      if (ladder.length > 0) {
        return ladder[0].section
      }
    }
    return run.section
  }

  // Match a performed drum hit against unresolved player notes in the active section.
  // Returns null when the hit is held for the next section, whose notes don't exist yet
  evaluateHit({
    voice,
    rawBeat,
    bpm,
    bypassShadow = false,
  }: {
    voice: DrumVoice
    rawBeat: number
    bpm: number
    bypassShadow?: boolean
  }): JudgmentResult | null {
    // Freeze scoring once the song is complete so post-victory grooving never alters stats
    if (this.songCompleted) {
      return null
    }

    // Per-voice hit shadow: hits arriving faster than minBeatSpacing / 2 cannot score a beat
    if (!bypassShadow) {
      const shadowBeats = (this.chart.minBeatSpacing ?? DEFAULT_MIN_BEAT_SPACING) / 2
      const prevHitBeat = this.lastHitBeatByVoice.get(voice)
      this.lastHitBeatByVoice.set(voice, rawBeat)
      if (prevHitBeat !== undefined && rawBeat >= prevHitBeat && rawBeat - prevHitBeat < shadowBeats) {
        this.activeRun.extraHits += 1
        this.activeRun.shadowedHits += 1
        return {
          grade: 'extra',
          voice,
          deltaMs: 0,
          timing: 'on-time',
          beat: rawBeat,
          loopIteration: this.activeRun.runId,
          shadowed: true,
        }
      }
    }

    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const runs = this.previousRun
      ? [this.previousRun, this.activeRun]
      : [this.activeRun]

    let bestMatch: {
      run: SectionRun
      note: ExpectedDrumNote
      key: string
      deltaBeats: number
    } | null = null

    for (const run of runs) {
      for (const note of run.section.expectedDrums) {
        if (note.role === 'boss' || note.voice !== voice) {
          continue
        }
        const key = `${run.runId}:${note.id}`
        if (this.resolvedKeys.has(key)) {
          continue
        }
        const targetRawBeat = run.startBeat + note.beat
        const deltaBeats = rawBeat - targetRawBeat
        if (Math.abs(deltaBeats) > goodWindowBeats) {
          continue
        }
        if (!bestMatch || Math.abs(deltaBeats) < Math.abs(bestMatch.deltaBeats)) {
          bestMatch = { run, note, key, deltaBeats }
        }
      }
    }

    // An early hit on the next section's first beat can't match yet, so hold it until the handover
    if (!bestMatch && rawBeat >= this.activeRun.endBeat - goodWindowBeats && rawBeat < this.activeRun.endBeat) {
      this.heldHits.push({ voice, rawBeat })
      return null
    }

    if (!bestMatch) {
      this.activeRun.extraHits += 1
      return {
        grade: 'extra',
        voice,
        deltaMs: 0,
        timing: 'on-time',
        beat: rawBeat,
        loopIteration: this.activeRun.runId,
      }
    }

    this.resolvedKeys.add(bestMatch.key)
    bestMatch.run.hits += 1

    const deltaMs = beatsToMs(bestMatch.deltaBeats, bpm)
    const absMs = Math.abs(deltaMs)
    const grade: JudgmentGrade =
      absMs <= this.windows.perfectMs ? 'perfect' : 'good'
    const timing: TimingDirection =
      absMs <= 12 ? 'on-time' : deltaMs < 0 ? 'early' : 'late'

    return {
      grade,
      voice,
      expectedId: bestMatch.note.id,
      deltaMs,
      timing,
      beat: bestMatch.note.beat,
      loopIteration: bestMatch.run.runId,
    }
  }

  // Sweep expired notes as misses and evaluate section Pass/Retry when reaching endBeat
  advance({
    rawBeat,
    bpm,
  }: {
    rawBeat: number
    bpm: number
  }): { misses: JudgmentResult[]; heldResults: JudgmentResult[]; outcome: SectionOutcome | null } {
    if (rawBeat < 0) {
      return { misses: [], heldResults: [], outcome: null }
    }

    // During post-victory cruise, keep rolling the chord loop with no misses or outcomes
    if (this.songCompleted) {
      while (rawBeat >= this.activeRun.endBeat) {
        this.previousRun = this.activeRun
        this.activeRun = this.createVictoryRun({
          sectionIndex: this.activeRun.sectionIndex,
          startBeat: this.activeRun.endBeat,
        })
      }
      return { misses: [], heldResults: [], outcome: null }
    }

    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const misses = this.sweepMisses(this.activeRun, rawBeat, goodWindowBeats)

    // Evaluate section completion once rawBeat crosses endBeat
    let outcome: SectionOutcome | null = null
    if (rawBeat >= this.activeRun.endBeat) {
      // Force-resolve any remaining unresolved notes in the completed section
      const trailingMisses = this.sweepMisses(this.activeRun, rawBeat, -1)
      misses.push(...trailingMisses)
      outcome = this.completeActiveSection(rawBeat)
    }

    // Once the next section has started, judge the hits held from just before it
    const heldResults: JudgmentResult[] = []
    if (outcome) {
      const held = this.heldHits
      this.heldHits = []
      for (const hit of held) {
        const result = this.evaluateHit({ ...hit, bpm, bypassShadow: true })
        if (result) {
          heldResults.push(result)
        }
      }
    }

    return { misses, heldResults, outcome }
  }

  getSnapshot(): SectionProgressSnapshot {
    const run = this.activeRun
    return {
      chartId: this.chart.id,
      chartTitle: this.chart.title,
      sectionIndex: run.sectionIndex,
      totalSections: this.chart.sections.length,
      sectionTitle: run.section.title,
      sectionMeasures: run.section.measures,
      phraseMeasures: run.section.phraseMeasures,
      attemptNumber: run.attemptNumber,
      intensity: run.section.intensity,
      sectionStartBeat: run.startBeat,
      sectionEndBeat: run.endBeat,
      sectionHits: run.hits,
      sectionTotalExpected: run.totalExpected,
      passThreshold: run.section.passThreshold,
      completedSections: Array.from(this.completedSections).sort((a, b) => a - b),
      songCompleted: this.songCompleted,
      lastOutcome: this.lastOutcome,
      isolation: run.isolation,
      tempoScale: run.tempoScale,
      recommendedBpm: run.recommendedBpm,
      backoffCount: this.backoffCount,
      sections: this.chart.sections.map((s) => ({
        id: s.id,
        index: s.index,
        title: s.title,
        group: s.group,
        measures: s.measures,
        intensity: s.intensity,
      })),
    }
  }

  private resetSectionAdaptiveState(): void {
    this.consecutiveFullFails = 0
    this.consecutiveStepFails = 0
    this.hasWovenBack = false
    this.backoffCount = 0
    this.tempoScale = 1
    this.isolationLadder = []
    this.isolationStepIndex = null
    this.chunkLadder = []
    this.chunkStepIndex = null
  }

  private getRecommendedBpm(): number {
    return computeEffectiveBpm({
      targetBpm: this.chart.defaultBpm,
      tempoScale: this.tempoScale,
      minBpm: this.adaptiveConfig.tempoConfig?.minBpm,
    })
  }

  private buildSectionEntryLadder(section: SongSection): IsolationStep[] {
    const partLadder = buildPartIsolationLadder(section)
    if (partLadder.length > 0) {
      return partLadder
    }
    if (this.adaptiveConfig.enablePhraseChunking) {
      return buildPhraseChunkLadder({
        section,
        chunkMeasures: this.adaptiveConfig.chunkMeasures ?? 1,
        beatsPerMeasure: this.chart.beatsPerMeasure,
      })
    }
    return []
  }

  private toIsolationProgress(step: IsolationStep): IsolationProgress {
    return {
      stepIndex: step.stepIndex,
      totalSteps: step.totalSteps,
      label: step.label,
      activeVoices: step.activeVoices,
      ...(step.activeParts ? { activeParts: step.activeParts } : {}),
      ...(step.chunk ? { chunk: step.chunk } : {}),
      ...(this.tempoScale < 1 ? { tempoScale: this.tempoScale } : {}),
    }
  }

  private getIsolationFailThreshold(): number {
    return this.hasWovenBack ? this.reweaveIsolationFails : this.initialIsolationFails
  }

  private createRun({
    sectionIndex,
    startBeat,
    attemptNumber,
    isolationStep,
  }: {
    sectionIndex: number
    startBeat: number
    attemptNumber: number
    isolationStep?: IsolationStep
  }): SectionRun {
    const section = isolationStep ? isolationStep.section : this.chart.sections[sectionIndex]
    const totalExpected = section.expectedDrums.filter((n) => n.role !== 'boss').length
    const isolation: IsolationProgress | null = isolationStep
      ? this.toIsolationProgress(isolationStep)
      : null
    return {
      runId: this.nextRunId++,
      sectionIndex,
      section,
      backingDrums: isolationStep ? isolationStep.backingDrums : [],
      isolation,
      tempoScale: this.tempoScale,
      recommendedBpm: this.getRecommendedBpm(),
      startBeat,
      endBeat: startBeat + section.totalBeats,
      attemptNumber,
      hits: 0,
      misses: 0,
      extraHits: 0,
      shadowedHits: 0,
      totalExpected,
    }
  }

  // Create a free-groove victory loop with the final section's chords and boss metadata but no obstacles
  private createVictoryRun({
    sectionIndex,
    startBeat,
  }: {
    sectionIndex: number
    startBeat: number
  }): SectionRun {
    const baseSection = this.chart.sections[sectionIndex]
    const section: SongSection = {
      ...baseSection,
      expectedDrums: [],
    }
    return {
      runId: this.nextRunId++,
      sectionIndex,
      section,
      backingDrums: [],
      isolation: null,
      tempoScale: 1,
      recommendedBpm: this.chart.defaultBpm,
      startBeat,
      endBeat: startBeat + section.totalBeats,
      attemptNumber: 1,
      hits: 0,
      misses: 0,
      extraHits: 0,
      shadowedHits: 0,
      totalExpected: 0,
    }
  }

  private sweepMisses(
    run: SectionRun,
    rawBeat: number,
    goodWindowBeats: number,
  ): JudgmentResult[] {
    const misses: JudgmentResult[] = []
    for (const note of run.section.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      const key = `${run.runId}:${note.id}`
      if (this.resolvedKeys.has(key)) {
        continue
      }
      const targetRawBeat = run.startBeat + note.beat
      if (goodWindowBeats < 0 || rawBeat - targetRawBeat > goodWindowBeats) {
        this.resolvedKeys.add(key)
        run.misses += 1
        misses.push({
          grade: 'miss',
          voice: note.voice,
          expectedId: note.id,
          deltaMs: this.windows.goodMs,
          timing: 'late',
          beat: note.beat,
          loopIteration: run.runId,
        })
      }
    }
    return misses
  }

  private completeActiveSection(rawBeat: number): SectionOutcome {
    const finished = this.activeRun
    const total = finished.totalExpected
    const accuracy = total === 0 ? 1 : finished.hits / total
    const accuracyPct = Math.round(accuracy * 100)
    const requiredPct = Math.round(finished.section.passThreshold * 100)
    const passed = accuracy >= finished.section.passThreshold

    this.previousRun = finished

    if (this.isolationStepIndex !== null) {
      return this.completeIsolationRun({
        finished,
        rawBeat,
        total,
        accuracyPct,
        requiredPct,
        passed,
      })
    }

    return this.completeFullRun({
      finished,
      rawBeat,
      total,
      accuracyPct,
      requiredPct,
      passed,
    })
  }

  // Advance through isolated sub-layers/chunks on pass, weave back after the last step, or retry on miss
  private completeIsolationRun({
    finished,
    rawBeat,
    total,
    accuracyPct,
    requiredPct,
    passed,
  }: {
    finished: SectionRun
    rawBeat: number
    total: number
    accuracyPct: number
    requiredPct: number
    passed: boolean
  }): SectionOutcome {
    const currentStepIndex = this.isolationStepIndex ?? 0
    const currentStep = this.isolationLadder[currentStepIndex]
    const inChunkMode = this.chunkStepIndex !== null
    const activeStep = inChunkMode
      ? this.chunkLadder[this.chunkStepIndex ?? 0]
      : currentStep

    if (!passed) {
      this.consecutiveStepFails += 1
      this.maybeStepTempoDown()

      // If struggling on a multi-measure isolation step, split into shorter phrase chunks
      const chunkThreshold = Math.max(1, this.adaptiveConfig.chunkFailThreshold ?? 2)
      if (
        !inChunkMode &&
        this.adaptiveConfig.enablePhraseChunking &&
        this.consecutiveStepFails >= chunkThreshold
      ) {
        const chunks = buildPhraseChunkLadder({
          section: currentStep.section,
          chunkMeasures: this.adaptiveConfig.chunkMeasures ?? 1,
          beatsPerMeasure: this.chart.beatsPerMeasure,
          backingDrums: currentStep.backingDrums,
          baseLabel: currentStep.label,
          activeVoices: currentStep.activeVoices,
          activeParts: currentStep.activeParts,
        })
        if (chunks.length > 0) {
          this.chunkLadder = chunks
          this.chunkStepIndex = 0
          this.consecutiveStepFails = 0
          const nextIsolation = this.toIsolationProgress(chunks[0])
          const outcome: SectionOutcome = {
            id: this.nextOutcomeId++,
            status: 'retrying',
            sectionIndex: finished.sectionIndex,
            sectionTitle: finished.section.title,
            sectionMeasures: finished.section.measures,
            hits: finished.hits,
            total,
            accuracyPct,
            requiredPct,
            attemptNumber: finished.attemptNumber,
            triggeredAtBeat: rawBeat,
            isolationTransition: 'entered',
            isolation: finished.isolation ?? undefined,
            nextIsolation,
            tempoScale: this.tempoScale,
            recommendedBpm: this.getRecommendedBpm(),
          }
          this.lastOutcome = outcome
          this.activeRun = this.createRun({
            sectionIndex: finished.sectionIndex,
            startBeat: finished.endBeat,
            attemptNumber: 1,
            isolationStep: chunks[0],
          })
          return outcome
        }
      }

      const outcome: SectionOutcome = {
        id: this.nextOutcomeId++,
        status: 'retrying',
        sectionIndex: finished.sectionIndex,
        sectionTitle: finished.section.title,
        sectionMeasures: finished.section.measures,
        hits: finished.hits,
        total,
        accuracyPct,
        requiredPct,
        attemptNumber: finished.attemptNumber,
        triggeredAtBeat: rawBeat,
        isolationTransition: 'retrying-step',
        isolation: finished.isolation ?? undefined,
        tempoScale: this.tempoScale,
        recommendedBpm: this.getRecommendedBpm(),
      }
      this.lastOutcome = outcome
      this.activeRun = this.createRun({
        sectionIndex: finished.sectionIndex,
        startBeat: finished.endBeat,
        attemptNumber: finished.attemptNumber + 1,
        isolationStep: activeStep,
      })
      return outcome
    }

    this.consecutiveStepFails = 0
    this.maybeStepTempoUp()

    // Advance through sub-chunks, or return to the parent isolation step after the last chunk
    if (inChunkMode) {
      const idx = this.chunkStepIndex ?? 0
      const hasMoreChunks = idx < this.chunkLadder.length - 1
      const nextStep = hasMoreChunks ? this.chunkLadder[idx + 1] : currentStep
      if (hasMoreChunks) {
        this.chunkStepIndex = idx + 1
      } else {
        this.chunkStepIndex = null
        this.chunkLadder = []
      }
      const nextIsolation = this.toIsolationProgress(nextStep)
      const outcome: SectionOutcome = {
        id: this.nextOutcomeId++,
        status: 'passed',
        sectionIndex: finished.sectionIndex,
        sectionTitle: finished.section.title,
        sectionMeasures: finished.section.measures,
        nextSectionTitle: nextStep.section.title,
        nextSectionMeasures: nextStep.section.measures,
        hits: finished.hits,
        total,
        accuracyPct,
        requiredPct,
        attemptNumber: finished.attemptNumber,
        triggeredAtBeat: rawBeat,
        isolationTransition: 'step-advanced',
        isolation: finished.isolation ?? undefined,
        nextIsolation,
        tempoScale: this.tempoScale,
        recommendedBpm: this.getRecommendedBpm(),
      }
      this.lastOutcome = outcome
      this.activeRun = this.createRun({
        sectionIndex: finished.sectionIndex,
        startBeat: finished.endBeat,
        attemptNumber: 1,
        isolationStep: nextStep,
      })
      return outcome
    }

    // Passed an isolation step: move to the next sub-layer, or weave back into the full section
    const hasMoreSteps = currentStepIndex < this.isolationLadder.length - 1
    if (hasMoreSteps) {
      const nextStep = this.isolationLadder[currentStepIndex + 1]
      this.isolationStepIndex = currentStepIndex + 1
      const nextIsolation = this.toIsolationProgress(nextStep)
      const outcome: SectionOutcome = {
        id: this.nextOutcomeId++,
        status: 'passed',
        sectionIndex: finished.sectionIndex,
        sectionTitle: finished.section.title,
        sectionMeasures: finished.section.measures,
        nextSectionTitle: finished.section.title,
        nextSectionMeasures: finished.section.measures,
        hits: finished.hits,
        total,
        accuracyPct,
        requiredPct,
        attemptNumber: finished.attemptNumber,
        triggeredAtBeat: rawBeat,
        isolationTransition: 'step-advanced',
        isolation: finished.isolation ?? undefined,
        nextIsolation,
        tempoScale: this.tempoScale,
        recommendedBpm: this.getRecommendedBpm(),
      }
      this.lastOutcome = outcome
      this.activeRun = this.createRun({
        sectionIndex: finished.sectionIndex,
        startBeat: finished.endBeat,
        attemptNumber: 1,
        isolationStep: nextStep,
      })
      return outcome
    }

    // Finished the final isolation step: return to the full section with a higher re-simplify threshold
    this.isolationStepIndex = null
    this.hasWovenBack = true
    this.consecutiveFullFails = 0
    const outcome: SectionOutcome = {
      id: this.nextOutcomeId++,
      status: 'passed',
      sectionIndex: finished.sectionIndex,
      sectionTitle: finished.section.title,
      sectionMeasures: finished.section.measures,
      nextSectionTitle: finished.section.title,
      nextSectionMeasures: finished.section.measures,
      hits: finished.hits,
      total,
      accuracyPct,
      requiredPct,
      attemptNumber: finished.attemptNumber,
      triggeredAtBeat: rawBeat,
      isolationTransition: 'weaving-back',
      isolation: finished.isolation ?? undefined,
      tempoScale: this.tempoScale,
      recommendedBpm: this.getRecommendedBpm(),
    }
    this.lastOutcome = outcome
    this.activeRun = this.createRun({
      sectionIndex: finished.sectionIndex,
      startBeat: finished.endBeat,
      attemptNumber: 1,
    })
    return outcome
  }

  private maybeStepTempoDown(): void {
    if (!this.adaptiveConfig.enableTempoScaling) {
      return
    }
    const threshold = Math.max(1, this.adaptiveConfig.tempoFailThreshold ?? 1)
    if (this.consecutiveStepFails >= threshold) {
      this.tempoScale = stepTempoScaleDown({
        currentScale: this.tempoScale,
        config: this.adaptiveConfig.tempoConfig,
      })
    }
  }

  private maybeStepTempoUp(): void {
    if (!this.adaptiveConfig.enableTempoScaling || this.tempoScale >= 1) {
      return
    }
    this.tempoScale = stepTempoScaleUp({
      currentScale: this.tempoScale,
      config: this.adaptiveConfig.tempoConfig,
    })
  }

  // Handle pass, retry, or automatic layer-isolation entry for the full section
  private completeFullRun({
    finished,
    rawBeat,
    total,
    accuracyPct,
    requiredPct,
    passed,
  }: {
    finished: SectionRun
    rawBeat: number
    total: number
    accuracyPct: number
    requiredPct: number
    passed: boolean
  }): SectionOutcome {
    if (passed) {
      this.consecutiveStepFails = 0

      // When tempo scaling is active and still slowed down, ramp tempo up before advancing sections
      if (this.adaptiveConfig.enableTempoScaling && this.tempoScale < 1) {
        this.maybeStepTempoUp()
        const outcome: SectionOutcome = {
          id: this.nextOutcomeId++,
          status: 'passed',
          sectionIndex: finished.sectionIndex,
          sectionTitle: finished.section.title,
          sectionMeasures: finished.section.measures,
          nextSectionTitle: finished.section.title,
          nextSectionMeasures: finished.section.measures,
          hits: finished.hits,
          total,
          accuracyPct,
          requiredPct,
          attemptNumber: finished.attemptNumber,
          triggeredAtBeat: rawBeat,
          tempoScale: this.tempoScale,
          recommendedBpm: this.getRecommendedBpm(),
        }
        this.lastOutcome = outcome
        this.activeRun = this.createRun({
          sectionIndex: finished.sectionIndex,
          startBeat: finished.endBeat,
          attemptNumber: 1,
        })
        return outcome
      }

      this.completedSections.add(finished.sectionIndex)
      const isFinalSection = finished.sectionIndex >= this.chart.sections.length - 1

      if (isFinalSection) {
        this.songCompleted = true
        this.consecutiveFullFails = 0
        this.heldHits = []
        const outcome: SectionOutcome = {
          id: this.nextOutcomeId++,
          status: 'song-complete',
          sectionIndex: finished.sectionIndex,
          sectionTitle: finished.section.title,
          sectionMeasures: finished.section.measures,
          hits: finished.hits,
          total,
          accuracyPct,
          requiredPct,
          attemptNumber: finished.attemptNumber,
          triggeredAtBeat: rawBeat,
        }
        this.lastOutcome = outcome
        // Keep final crescendo chords looping with no obstacles so the player can ride the victory groove
        this.activeRun = this.createVictoryRun({
          sectionIndex: finished.sectionIndex,
          startBeat: finished.endBeat,
        })
        return outcome
      }

      const nextIndex = finished.sectionIndex + 1
      const nextSection = this.chart.sections[nextIndex]
      const outcome: SectionOutcome = {
        id: this.nextOutcomeId++,
        status: 'passed',
        sectionIndex: finished.sectionIndex,
        sectionTitle: finished.section.title,
        sectionMeasures: finished.section.measures,
        nextSectionTitle: nextSection.title,
        nextSectionMeasures: nextSection.measures,
        hits: finished.hits,
        total,
        accuracyPct,
        requiredPct,
        attemptNumber: finished.attemptNumber,
        triggeredAtBeat: rawBeat,
      }
      this.lastOutcome = outcome
      this.resetSectionAdaptiveState()
      this.activeRun = this.createRun({
        sectionIndex: nextIndex,
        startBeat: finished.endBeat,
        attemptNumber: 1,
      })
      return outcome
    }

    // Track consecutive full-section failures and auto-isolate on threshold or heavy thrashing
    this.consecutiveFullFails += 1
    this.consecutiveStepFails += 1
    this.maybeStepTempoDown()
    const failThreshold = this.getIsolationFailThreshold()
    const thrashing = finished.shadowedHits >= THRASH_SHADOW_THRESHOLD
    const baseSection = this.chart.sections[finished.sectionIndex]
    const ladder =
      this.consecutiveFullFails >= failThreshold || thrashing
        ? this.buildSectionEntryLadder(baseSection)
        : []

    if (ladder.length > 0) {
      this.isolationLadder = ladder
      this.isolationStepIndex = 0
      this.consecutiveFullFails = 0
      this.consecutiveStepFails = 0
      this.backoffCount += 1
      const firstStep = ladder[0]
      const nextIsolation = this.toIsolationProgress(firstStep)
      const outcome: SectionOutcome = {
        id: this.nextOutcomeId++,
        status: 'retrying',
        sectionIndex: finished.sectionIndex,
        sectionTitle: finished.section.title,
        sectionMeasures: finished.section.measures,
        hits: finished.hits,
        total,
        accuracyPct,
        requiredPct,
        attemptNumber: finished.attemptNumber,
        triggeredAtBeat: rawBeat,
        isolationTransition: 'entered',
        nextIsolation,
        tempoScale: this.tempoScale,
        recommendedBpm: this.getRecommendedBpm(),
      }
      this.lastOutcome = outcome
      this.activeRun = this.createRun({
        sectionIndex: finished.sectionIndex,
        startBeat: finished.endBeat,
        attemptNumber: 1,
        isolationStep: firstStep,
      })
      return outcome
    }

    // Below backoff threshold or single-voice section: retry the full section on the next barline
    const outcome: SectionOutcome = {
      id: this.nextOutcomeId++,
      status: 'retrying',
      sectionIndex: finished.sectionIndex,
      sectionTitle: finished.section.title,
      sectionMeasures: finished.section.measures,
      hits: finished.hits,
      total,
      accuracyPct,
      requiredPct,
      attemptNumber: finished.attemptNumber,
      triggeredAtBeat: rawBeat,
      tempoScale: this.tempoScale,
      recommendedBpm: this.getRecommendedBpm(),
    }
    this.lastOutcome = outcome
    this.activeRun = this.createRun({
      sectionIndex: finished.sectionIndex,
      startBeat: finished.endBeat,
      attemptNumber: finished.attemptNumber + 1,
    })
    return outcome
  }
}
