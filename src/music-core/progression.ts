import type { DrumVoice } from './events'
import type { ExpectedDrumNote, HarmonyChord } from './fixtures'
import {
  TIMING_WINDOW_PRESETS,
  type JudgmentGrade,
  type JudgmentResult,
  type TimingDirection,
  type TimingWindowsMs,
} from './judgment'
import { beatsToMs, msToBeats } from './transport'

export type SongSectionKind = 'groove' | 'call-response'

export type CrescendoIntensity = 0 | 1 | 2 | 3

export interface SongSection {
  readonly id: string
  readonly index: number
  readonly title: string
  readonly kind: SongSectionKind
  readonly measures: number
  readonly phraseMeasures: number
  readonly totalBeats: number
  readonly passThreshold: number
  readonly intensity: CrescendoIntensity
  readonly expectedDrums: readonly ExpectedDrumNote[]
  readonly chords: readonly HarmonyChord[]
}

export interface SongChart {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly mode: 'traversal' | 'boss'
  readonly defaultBpm: number
  readonly beatsPerMeasure: number
  readonly sections: readonly SongSection[]
}

export interface SectionRun {
  readonly runId: number
  readonly sectionIndex: number
  readonly section: SongSection
  readonly startBeat: number
  readonly endBeat: number
  readonly attemptNumber: number
  hits: number
  misses: number
  readonly totalExpected: number
}

export type PhraseOutcomeStatus = 'passed' | 'retrying' | 'song-complete'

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
  readonly accuracyPct: number
  readonly requiredPct: number
  readonly attemptNumber: number
  readonly triggeredAtBeat: number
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
  readonly sections: readonly {
    readonly id: string
    readonly index: number
    readonly title: string
    readonly measures: number
    readonly intensity: CrescendoIntensity
  }[]
}

// Eight-measure harmonic arc (Am -> F -> C -> G -> Dm -> F -> C -> E7/G) for rich song continuity
const EXTENDED_CHORD_PALETTE: readonly Omit<HarmonyChord, 'id' | 'beat' | 'durationBeats'>[] = [
  { symbol: 'Am', midiNotes: [45, 57, 60, 64], color: '#6366f1' },
  { symbol: 'F', midiNotes: [41, 53, 57, 60], color: '#38bdf8' },
  { symbol: 'C', midiNotes: [48, 60, 64, 67], color: '#34d399' },
  { symbol: 'G', midiNotes: [43, 55, 59, 62], color: '#f59e0b' },
  { symbol: 'Dm', midiNotes: [50, 57, 62, 65], color: '#a855f7' },
  { symbol: 'Fmaj7', midiNotes: [41, 53, 57, 64], color: '#22d3ee' },
  { symbol: 'Cadd9', midiNotes: [48, 60, 62, 67], color: '#10b981' },
  { symbol: 'G7', midiNotes: [43, 55, 59, 65], color: '#fb923c' },
]

function buildChordCycle({
  prefix,
  measures,
  measuresPerChord = 1,
}: {
  prefix: string
  measures: number
  measuresPerChord?: number
}): HarmonyChord[] {
  const chords: HarmonyChord[] = []
  let measure = 0
  let chordIndex = 0
  while (measure < measures) {
    const template = EXTENDED_CHORD_PALETTE[chordIndex % EXTENDED_CHORD_PALETTE.length]
    const span = Math.min(measuresPerChord, measures - measure)
    chords.push({
      id: `${prefix}-ch-${chordIndex}`,
      beat: measure * 4,
      durationBeats: span * 4,
      symbol: template.symbol,
      midiNotes: template.midiNotes,
      color: template.color,
    })
    measure += span
    chordIndex += 1
  }
  return chords
}

function buildGrooveNotes({
  prefix,
  measures,
  hiHatStep,
  doubleKick,
  endCrashFill,
}: {
  prefix: string
  measures: number
  hiHatStep: number
  doubleKick: boolean
  endCrashFill: boolean
}): ExpectedDrumNote[] {
  const notes: ExpectedDrumNote[] = []
  let idx = 1

  for (let m = 0; m < measures; m += 1) {
    const base = m * 4
    const isFinalBar = m === measures - 1

    // Kick foundation on beats 1 and 3, with optional syncopated "and of 3"
    notes.push({
      id: `${prefix}-n-${idx++}`,
      beat: base + 0,
      voice: 'kick',
      role: 'player',
      accent: true,
    })
    notes.push({
      id: `${prefix}-n-${idx++}`,
      beat: base + 2,
      voice: 'kick',
      role: 'player',
    })
    if (doubleKick && (m % 2 === 1 || measures === 1)) {
      notes.push({
        id: `${prefix}-n-${idx++}`,
        beat: base + 2.5,
        voice: 'kick',
        role: 'player',
      })
    }

    // Backbeat snare on 2 and 4
    notes.push({
      id: `${prefix}-n-${idx++}`,
      beat: base + 1,
      voice: 'snare',
      role: 'player',
      accent: true,
    })
    notes.push({
      id: `${prefix}-n-${idx++}`,
      beat: base + 3,
      voice: 'snare',
      role: 'player',
      accent: true,
    })

    // Hi-hat pulse (omit when hiHatStep <= 0 for minimal 1-bar starter)
    if (hiHatStep > 0) {
      for (let offset = 0; offset < 4; offset += hiHatStep) {
        if (endCrashFill && isFinalBar && offset >= 3) {
          continue
        }
        notes.push({
          id: `${prefix}-n-${idx++}`,
          beat: base + offset,
          voice: 'hihat-closed',
          role: 'player',
        })
      }
    }

    // Optional climax turnaround fill on the final bar
    if (endCrashFill && isFinalBar) {
      notes.push({
        id: `${prefix}-n-${idx++}`,
        beat: base + 3.5,
        voice: 'snare',
        role: 'player',
        accent: true,
      })
    }
  }

  return notes.sort((a, b) => a.beat - b.beat)
}

function buildCallResponseSection({
  id,
  index,
  title,
  phraseMeasures,
  intensity,
  hits,
}: {
  id: string
  index: number
  title: string
  phraseMeasures: number
  intensity: CrescendoIntensity
  hits: readonly { beat: number; voice: DrumVoice }[]
}): SongSection {
  const phraseBeats = phraseMeasures * 4
  const totalMeasures = phraseMeasures * 2
  const notes: ExpectedDrumNote[] = []
  let idx = 1

  for (const hit of hits) {
    notes.push({
      id: `${id}-boss-${idx++}`,
      beat: hit.beat,
      voice: hit.voice,
      role: 'boss',
    })
    notes.push({
      id: `${id}-echo-${idx++}`,
      beat: phraseBeats + hit.beat,
      voice: hit.voice,
      role: 'player',
    })
  }

  return {
    id,
    index,
    title,
    kind: 'call-response',
    measures: totalMeasures,
    phraseMeasures,
    totalBeats: totalMeasures * 4,
    passThreshold: 0.7,
    intensity,
    expectedDrums: notes.sort((a, b) => a.beat - b.beat),
    chords: buildChordCycle({
      prefix: id,
      measures: totalMeasures,
      measuresPerChord: Math.max(1, Math.min(2, phraseMeasures)),
    }),
  }
}

// Progressive Traversal song: 1 bar -> 2 bars -> 4 bars -> 8 bars with rising instrumentation
export const HORIZON_BLOOM_SONG: SongChart = {
  id: 'horizon-bloom',
  title: 'Horizon Bloom (1→2→4→8 Bars)',
  description: 'Start with a 1-bar pulse and build through 2, 4, and 8-bar crescendo sections',
  mode: 'traversal',
  defaultBpm: 84,
  beatsPerMeasure: 4,
  sections: [
    {
      id: 'hb-1',
      index: 0,
      title: 'Spark',
      kind: 'groove',
      measures: 1,
      phraseMeasures: 1,
      totalBeats: 4,
      passThreshold: 0.7,
      intensity: 0,
      expectedDrums: buildGrooveNotes({
        prefix: 'hb1',
        measures: 1,
        hiHatStep: 0,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'hb1', measures: 1 }),
    },
    {
      id: 'hb-2',
      index: 1,
      title: 'Pulse',
      kind: 'groove',
      measures: 2,
      phraseMeasures: 2,
      totalBeats: 8,
      passThreshold: 0.7,
      intensity: 1,
      expectedDrums: buildGrooveNotes({
        prefix: 'hb2',
        measures: 2,
        hiHatStep: 1,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'hb2', measures: 2 }),
    },
    {
      id: 'hb-3',
      index: 2,
      title: 'Momentum',
      kind: 'groove',
      measures: 4,
      phraseMeasures: 4,
      totalBeats: 16,
      passThreshold: 0.7,
      intensity: 2,
      expectedDrums: buildGrooveNotes({
        prefix: 'hb3',
        measures: 4,
        hiHatStep: 0.5,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'hb3', measures: 4 }),
    },
    {
      id: 'hb-4',
      index: 3,
      title: 'Full Crescendo',
      kind: 'groove',
      measures: 8,
      phraseMeasures: 8,
      totalBeats: 32,
      passThreshold: 0.7,
      intensity: 3,
      expectedDrums: buildGrooveNotes({
        prefix: 'hb4',
        measures: 8,
        hiHatStep: 0.5,
        doubleKick: true,
        endCrashFill: true,
      }),
      chords: buildChordCycle({ prefix: 'hb4', measures: 8 }),
    },
  ],
}

// Gentler Traversal song with quarter-note hi-hats for relaxed groove practice
export const STEADY_SPARK_SONG: SongChart = {
  id: 'steady-spark',
  title: 'Steady Spark (Quarter Pulse)',
  description: 'Relaxed 1→2→4→4 bar progression with quarter-note hi-hats',
  mode: 'traversal',
  defaultBpm: 76,
  beatsPerMeasure: 4,
  sections: [
    {
      id: 'ss-1',
      index: 0,
      title: 'Awaken',
      kind: 'groove',
      measures: 1,
      phraseMeasures: 1,
      totalBeats: 4,
      passThreshold: 0.7,
      intensity: 0,
      expectedDrums: buildGrooveNotes({
        prefix: 'ss1',
        measures: 1,
        hiHatStep: 0,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'ss1', measures: 1 }),
    },
    {
      id: 'ss-2',
      index: 1,
      title: 'Stride',
      kind: 'groove',
      measures: 2,
      phraseMeasures: 2,
      totalBeats: 8,
      passThreshold: 0.7,
      intensity: 1,
      expectedDrums: buildGrooveNotes({
        prefix: 'ss2',
        measures: 2,
        hiHatStep: 1,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'ss2', measures: 2 }),
    },
    {
      id: 'ss-3',
      index: 2,
      title: 'Flow',
      kind: 'groove',
      measures: 4,
      phraseMeasures: 4,
      totalBeats: 16,
      passThreshold: 0.7,
      intensity: 2,
      expectedDrums: buildGrooveNotes({
        prefix: 'ss3',
        measures: 4,
        hiHatStep: 1,
        doubleKick: false,
        endCrashFill: false,
      }),
      chords: buildChordCycle({ prefix: 'ss3', measures: 4 }),
    },
    {
      id: 'ss-4',
      index: 3,
      title: 'Bloom',
      kind: 'groove',
      measures: 4,
      phraseMeasures: 4,
      totalBeats: 16,
      passThreshold: 0.7,
      intensity: 3,
      expectedDrums: buildGrooveNotes({
        prefix: 'ss4',
        measures: 4,
        hiHatStep: 1,
        doubleKick: true,
        endCrashFill: true,
      }),
      chords: buildChordCycle({ prefix: 'ss4', measures: 4 }),
    },
  ],
}

// Escalating Boss Echo song: 1-bar -> 1-bar -> 2-bar -> 4-bar call-and-response phrases
export const ECHO_SENTINEL_SONG: SongChart = {
  id: 'echo-sentinel',
  title: 'Echo Sentinel (1→1→2→4 Bar Phrases)',
  description: 'Master short 1-bar echoes to unlock 2-bar and 4-bar boss phrases',
  mode: 'boss',
  defaultBpm: 82,
  beatsPerMeasure: 4,
  sections: [
    buildCallResponseSection({
      id: 'es-1',
      index: 0,
      title: 'Awakening',
      phraseMeasures: 1,
      intensity: 0,
      hits: [
        { beat: 0, voice: 'kick' },
        { beat: 1, voice: 'snare' },
        { beat: 2, voice: 'kick' },
        { beat: 3, voice: 'snare' },
      ],
    }),
    buildCallResponseSection({
      id: 'es-2',
      index: 1,
      title: 'Double Pulse',
      phraseMeasures: 1,
      intensity: 1,
      hits: [
        { beat: 0, voice: 'kick' },
        { beat: 1, voice: 'snare' },
        { beat: 2, voice: 'kick' },
        { beat: 2.5, voice: 'kick' },
        { beat: 3, voice: 'snare' },
      ],
    }),
    buildCallResponseSection({
      id: 'es-3',
      index: 2,
      title: 'Resonance',
      phraseMeasures: 2,
      intensity: 2,
      hits: [
        { beat: 0, voice: 'kick' },
        { beat: 0, voice: 'hihat-closed' },
        { beat: 1, voice: 'snare' },
        { beat: 2, voice: 'kick' },
        { beat: 3, voice: 'snare' },
        { beat: 4, voice: 'kick' },
        { beat: 5, voice: 'snare' },
        { beat: 6, voice: 'kick' },
        { beat: 6.5, voice: 'kick' },
        { beat: 7, voice: 'snare' },
      ],
    }),
    buildCallResponseSection({
      id: 'es-4',
      index: 3,
      title: 'Full Bloom',
      phraseMeasures: 4,
      intensity: 3,
      hits: [
        // Bar 1
        { beat: 0, voice: 'kick' },
        { beat: 1, voice: 'snare' },
        { beat: 2, voice: 'kick' },
        { beat: 3, voice: 'snare' },
        // Bar 2
        { beat: 4, voice: 'kick' },
        { beat: 5, voice: 'snare' },
        { beat: 6, voice: 'kick' },
        { beat: 6.5, voice: 'kick' },
        { beat: 7, voice: 'snare' },
        // Bar 3
        { beat: 8, voice: 'kick' },
        { beat: 8, voice: 'hihat-closed' },
        { beat: 9, voice: 'snare' },
        { beat: 10, voice: 'kick' },
        { beat: 10, voice: 'hihat-closed' },
        { beat: 11, voice: 'snare' },
        // Bar 4 climax tom/snare fill
        { beat: 12, voice: 'kick' },
        { beat: 13, voice: 'snare' },
        { beat: 14, voice: 'tom-high' },
        { beat: 14.5, voice: 'tom-mid' },
        { beat: 15, voice: 'tom-low' },
        { beat: 15.5, voice: 'snare' },
      ],
    }),
  ],
}

export const TRAVERSAL_SONGS: readonly SongChart[] = [
  HORIZON_BLOOM_SONG,
  STEADY_SPARK_SONG,
]

// Deterministic multi-section judge and Pass/Retry progression tracker
export class SectionTracker {
  private chart: SongChart
  private windows: TimingWindowsMs
  private activeRun: SectionRun
  private previousRun: SectionRun | null = null
  private resolvedKeys = new Set<string>()
  private completedSections = new Set<number>()
  private songCompleted = false
  private lastOutcome: SectionOutcome | null = null
  private nextRunId = 1
  private nextOutcomeId = 1

  constructor({
    chart,
    windows = TIMING_WINDOW_PRESETS.generous,
  }: {
    chart: SongChart
    windows?: TimingWindowsMs
  }) {
    this.chart = chart
    this.windows = windows
    this.activeRun = this.createRun({ sectionIndex: 0, startBeat: 0, attemptNumber: 1 })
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
    this.nextRunId = 1
    this.activeRun = this.createRun({ sectionIndex: 0, startBeat: 0, attemptNumber: 1 })
  }

  // Preview which section will follow activeRun based on current hit trajectory
  getProjectedNextSection(): SongSection {
    const run = this.activeRun
    const remaining = Math.max(0, run.totalExpected - run.hits - run.misses)
    const maxPossibleAcc =
      run.totalExpected === 0 ? 1 : (run.hits + remaining) / run.totalExpected
    const onTrackToPass = maxPossibleAcc >= run.section.passThreshold
    if (onTrackToPass && run.sectionIndex < this.chart.sections.length - 1) {
      return this.chart.sections[run.sectionIndex + 1]
    }
    return run.section
  }

  // Match a performed drum hit against unresolved player notes in the active section
  evaluateHit({
    voice,
    rawBeat,
    bpm,
  }: {
    voice: DrumVoice
    rawBeat: number
    bpm: number
  }): JudgmentResult {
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

    if (!bestMatch) {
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
  }): { misses: JudgmentResult[]; outcome: SectionOutcome | null } {
    if (rawBeat < 0) {
      return { misses: [], outcome: null }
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

    return { misses, outcome }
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
      sections: this.chart.sections.map((s) => ({
        id: s.id,
        index: s.index,
        title: s.title,
        measures: s.measures,
        intensity: s.intensity,
      })),
    }
  }

  private createRun({
    sectionIndex,
    startBeat,
    attemptNumber,
  }: {
    sectionIndex: number
    startBeat: number
    attemptNumber: number
  }): SectionRun {
    const section = this.chart.sections[sectionIndex]
    const totalExpected = section.expectedDrums.filter((n) => n.role !== 'boss').length
    return {
      runId: this.nextRunId++,
      sectionIndex,
      section,
      startBeat,
      endBeat: startBeat + section.totalBeats,
      attemptNumber,
      hits: 0,
      misses: 0,
      totalExpected,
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

    if (passed) {
      this.completedSections.add(finished.sectionIndex)
      const isFinalSection = finished.sectionIndex >= this.chart.sections.length - 1

      if (isFinalSection) {
        this.songCompleted = true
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
        // Keep final crescendo looping so the player can ride the victory groove
        this.activeRun = this.createRun({
          sectionIndex: finished.sectionIndex,
          startBeat: finished.endBeat,
          attemptNumber: finished.attemptNumber + 1,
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
      this.activeRun = this.createRun({
        sectionIndex: nextIndex,
        startBeat: finished.endBeat,
        attemptNumber: 1,
      })
      return outcome
    }

    // Accuracy below pass threshold: explicitly retry the current section on the next barline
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
