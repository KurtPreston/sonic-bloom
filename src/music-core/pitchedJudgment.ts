import {
  TIMING_WINDOW_PRESETS,
  type JudgmentGrade,
  type TimingDirection,
  type TimingWindowsMs,
} from './judgment'
import type { ExpectedPitchedNote } from './songCharts'
import { beatsToMs, msToBeats } from './transport'

export const DEFAULT_CHORD_ROLL_MS = 50
const BEAT_CLUSTER_EPSILON = 1e-4

export interface PitchedTargetNote {
  readonly id: string
  readonly beat: number
  readonly midiNote: number
  readonly durationBeats?: number
  readonly part?: string
  readonly role?: 'player' | 'boss'
}

export interface PitchedJudgmentResult {
  readonly grade: JudgmentGrade
  readonly midiNote: number
  readonly expectedId?: string
  readonly part?: string
  readonly deltaMs: number
  readonly timing: TimingDirection
  readonly beat: number
  readonly loopIteration: number
}

export interface EvaluatePitchedNoteParams {
  readonly midiNote: number
  readonly rawBeat: number
  readonly bpm: number
}

export interface ChordClusterTarget {
  readonly id: string
  readonly beat: number
  readonly midiNotes: readonly number[]
  readonly durationBeats?: number
  readonly part?: string
  readonly parts?: readonly string[]
  readonly role?: 'player' | 'boss'
}

export type ChordJudgmentGrade = JudgmentGrade | 'pending'

export interface ChordJudgmentResult {
  readonly grade: ChordJudgmentGrade
  readonly clusterId?: string
  readonly midiNote?: number
  readonly expectedNotes: readonly number[]
  readonly matchedNotes: readonly number[]
  readonly missingNotes: readonly number[]
  readonly deltaMs: number
  readonly rollSpreadMs: number
  readonly timing: TimingDirection
  readonly beat: number
  readonly loopIteration: number
}

function classifyTiming(deltaMs: number): TimingDirection {
  if (Math.abs(deltaMs) <= 12) {
    return 'on-time'
  }
  return deltaMs < 0 ? 'early' : 'late'
}

function matchesActiveParts(
  part: string | undefined,
  activeParts: ReadonlySet<string> | null,
): boolean {
  if (!activeParts) {
    return true
  }
  return part !== undefined && activeParts.has(part)
}

function normalizeActiveParts(
  activeParts?: readonly string[],
): ReadonlySet<string> | null {
  if (!activeParts || activeParts.length === 0) {
    return null
  }
  return new Set(activeParts)
}

// Group individual ExpectedPitchedNotes occurring on the same beat into polyphonic chord clusters
export function groupNotesIntoChordClusters({
  notes,
  activeParts,
  idPrefix = 'chord',
}: {
  readonly notes: readonly ExpectedPitchedNote[]
  readonly activeParts?: readonly string[]
  readonly idPrefix?: string
}): ChordClusterTarget[] {
  const partFilter = normalizeActiveParts(activeParts)
  const filtered = notes
    .filter(
      (note) =>
        note.role !== 'boss' && matchesActiveParts(note.part, partFilter),
    )
    .sort((a, b) => a.beat - b.beat || a.midiNote - b.midiNote)

  const clusters: ChordClusterTarget[] = []
  let index = 0

  while (index < filtered.length) {
    const first = filtered[index]
    const midiSet = new Set<number>([first.midiNote])
    const partSet = new Set<string>()
    if (first.part) {
      partSet.add(first.part)
    }
    let maxDuration = first.durationBeats

    let cursor = index + 1
    while (
      cursor < filtered.length &&
      Math.abs(filtered[cursor].beat - first.beat) <= BEAT_CLUSTER_EPSILON
    ) {
      const next = filtered[cursor]
      midiSet.add(next.midiNote)
      if (next.part) {
        partSet.add(next.part)
      }
      if (next.durationBeats > maxDuration) {
        maxDuration = next.durationBeats
      }
      cursor += 1
    }

    const parts = Array.from(partSet)
    const midiNotes = Array.from(midiSet).sort((a, b) => a - b)
    clusters.push({
      id: midiNotes.length === 1 ? first.id : `${idPrefix}-${clusters.length + 1}`,
      beat: first.beat,
      midiNotes,
      durationBeats: maxDuration,
      ...(parts.length === 1 ? { part: parts[0] } : {}),
      ...(parts.length > 0 ? { parts } : {}),
      role: 'player',
    })
    index = cursor
  }

  return clusters
}

// Deterministic onset matcher for monophonic pitched note streams with optional part filtering
export class MonophonicPitchedJudge {
  private allExpected: readonly PitchedTargetNote[]
  private expected: readonly PitchedTargetNote[] = []
  private loopBeats: number
  private windows: TimingWindowsMs
  private activeParts: ReadonlySet<string> | null
  private resolvedKeys = new Set<string>()

  constructor({
    expected,
    loopBeats,
    windows = TIMING_WINDOW_PRESETS.generous,
    activeParts,
  }: {
    readonly expected: readonly PitchedTargetNote[]
    readonly loopBeats: number
    readonly windows?: TimingWindowsMs
    readonly activeParts?: readonly string[]
  }) {
    this.allExpected = expected
    this.loopBeats = loopBeats
    this.windows = windows
    this.activeParts = normalizeActiveParts(activeParts)
    this.rebuildExpected()
  }

  setWindows(windows: TimingWindowsMs): void {
    this.windows = windows
  }

  setActiveParts(activeParts?: readonly string[]): void {
    this.activeParts = normalizeActiveParts(activeParts)
    this.resolvedKeys.clear()
    this.rebuildExpected()
  }

  setFixture({
    expected,
    loopBeats,
  }: {
    readonly expected: readonly PitchedTargetNote[]
    readonly loopBeats: number
  }): void {
    this.allExpected = expected
    this.loopBeats = loopBeats
    this.resolvedKeys.clear()
    this.rebuildExpected()
  }

  reset(): void {
    this.resolvedKeys.clear()
  }

  // Match a performed MIDI note-on against the closest unresolved target of the same pitch
  evaluateNoteOn({
    midiNote,
    rawBeat,
    bpm,
  }: EvaluatePitchedNoteParams): PitchedJudgmentResult {
    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const baseLoop = Math.max(0, Math.floor(rawBeat / this.loopBeats))
    const uniqueLoops = Array.from(
      new Set([Math.max(0, baseLoop - 1), baseLoop, baseLoop + 1]),
    )

    let bestMatch: {
      note: PitchedTargetNote
      loopIteration: number
      key: string
      deltaBeats: number
    } | null = null

    for (const loopIteration of uniqueLoops) {
      for (const note of this.expected) {
        if (note.midiNote !== midiNote) {
          continue
        }
        const key = `${loopIteration}:${note.id}`
        if (this.resolvedKeys.has(key)) {
          continue
        }
        const targetRawBeat = loopIteration * this.loopBeats + note.beat
        const deltaBeats = rawBeat - targetRawBeat
        if (Math.abs(deltaBeats) > goodWindowBeats) {
          continue
        }
        if (!bestMatch || Math.abs(deltaBeats) < Math.abs(bestMatch.deltaBeats)) {
          bestMatch = { note, loopIteration, key, deltaBeats }
        }
      }
    }

    if (!bestMatch) {
      return {
        grade: 'extra',
        midiNote,
        deltaMs: 0,
        timing: 'on-time',
        beat: rawBeat,
        loopIteration: baseLoop,
      }
    }

    this.resolvedKeys.add(bestMatch.key)
    const deltaMs = beatsToMs(bestMatch.deltaBeats, bpm)
    const grade: JudgmentGrade =
      Math.abs(deltaMs) <= this.windows.perfectMs ? 'perfect' : 'good'

    return {
      grade,
      midiNote,
      expectedId: bestMatch.note.id,
      ...(bestMatch.note.part !== undefined ? { part: bestMatch.note.part } : {}),
      deltaMs,
      timing: classifyTiming(deltaMs),
      beat: bestMatch.note.beat,
      loopIteration: bestMatch.loopIteration,
    }
  }

  // Sweep any pitched targets whose late window has expired without a matching note-on
  collectMisses(rawBeat: number, bpm: number): PitchedJudgmentResult[] {
    if (rawBeat < 0) {
      return []
    }

    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const currentLoop = Math.floor(rawBeat / this.loopBeats)
    const startLoop = Math.max(0, currentLoop - 1)
    const misses: PitchedJudgmentResult[] = []

    for (let loopIteration = startLoop; loopIteration <= currentLoop; loopIteration += 1) {
      for (const note of this.expected) {
        const key = `${loopIteration}:${note.id}`
        if (this.resolvedKeys.has(key)) {
          continue
        }
        const targetRawBeat = loopIteration * this.loopBeats + note.beat
        if (rawBeat - targetRawBeat > goodWindowBeats) {
          this.resolvedKeys.add(key)
          misses.push({
            grade: 'miss',
            midiNote: note.midiNote,
            expectedId: note.id,
            ...(note.part !== undefined ? { part: note.part } : {}),
            deltaMs: this.windows.goodMs,
            timing: 'late',
            beat: note.beat,
            loopIteration,
          })
        }
      }
    }

    return misses
  }

  private rebuildExpected(): void {
    this.expected = this.allExpected.filter(
      (note) =>
        note.role !== 'boss' && matchesActiveParts(note.part, this.activeParts),
    )
  }
}

interface PendingClusterState {
  readonly cluster: ChordClusterTarget
  readonly loopIteration: number
  readonly firstHitBeat: number
  readonly matchedHits: Map<number, { readonly rawBeat: number; readonly deltaMs: number }>
}

// Polyphonic chord-cluster matcher supporting configurable chord-roll tolerance and part filtering
export class PolyphonicChordJudge {
  private allClusters: readonly ChordClusterTarget[]
  private clusters: readonly ChordClusterTarget[] = []
  private loopBeats: number
  private windows: TimingWindowsMs
  private chordRollMs: number
  private activeParts: ReadonlySet<string> | null
  private resolvedKeys = new Set<string>()
  private pending = new Map<string, PendingClusterState>()

  constructor({
    clusters,
    loopBeats,
    windows = TIMING_WINDOW_PRESETS.generous,
    chordRollMs = DEFAULT_CHORD_ROLL_MS,
    activeParts,
  }: {
    readonly clusters: readonly ChordClusterTarget[]
    readonly loopBeats: number
    readonly windows?: TimingWindowsMs
    readonly chordRollMs?: number
    readonly activeParts?: readonly string[]
  }) {
    this.allClusters = clusters
    this.loopBeats = loopBeats
    this.windows = windows
    this.chordRollMs = Math.max(0, chordRollMs)
    this.activeParts = normalizeActiveParts(activeParts)
    this.rebuildClusters()
  }

  setWindows(windows: TimingWindowsMs): void {
    this.windows = windows
  }

  setChordRollMs(chordRollMs: number): void {
    this.chordRollMs = Math.max(0, chordRollMs)
  }

  setActiveParts(activeParts?: readonly string[]): void {
    this.activeParts = normalizeActiveParts(activeParts)
    this.reset()
    this.rebuildClusters()
  }

  setFixture({
    clusters,
    loopBeats,
  }: {
    readonly clusters: readonly ChordClusterTarget[]
    readonly loopBeats: number
  }): void {
    this.allClusters = clusters
    this.loopBeats = loopBeats
    this.reset()
    this.rebuildClusters()
  }

  reset(): void {
    this.resolvedKeys.clear()
    this.pending.clear()
  }

  // Match a performed MIDI note-on toward an in-progress or new chord cluster within roll tolerance
  evaluateNoteOn({
    midiNote,
    rawBeat,
    bpm,
  }: EvaluatePitchedNoteParams): ChordJudgmentResult {
    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const rollWindowBeats = msToBeats(this.chordRollMs, bpm)
    const baseLoop = Math.max(0, Math.floor(rawBeat / this.loopBeats))
    const uniqueLoops = Array.from(
      new Set([Math.max(0, baseLoop - 1), baseLoop, baseLoop + 1]),
    )

    let bestCandidate: {
      cluster: ChordClusterTarget
      loopIteration: number
      key: string
      deltaBeats: number
      inProgress: boolean
    } | null = null

    // Search unresolved clusters containing midiNote, preferring already-started clusters within roll window
    for (const loopIteration of uniqueLoops) {
      for (const cluster of this.clusters) {
        if (!cluster.midiNotes.includes(midiNote)) {
          continue
        }
        const key = `${loopIteration}:${cluster.id}`
        if (this.resolvedKeys.has(key)) {
          continue
        }

        const existing = this.pending.get(key)
        if (existing) {
          if (existing.matchedHits.has(midiNote)) {
            continue
          }
          const rollDeltaBeats = rawBeat - existing.firstHitBeat
          if (rollDeltaBeats < -1e-6 || rollDeltaBeats > rollWindowBeats) {
            continue
          }
        }

        const targetRawBeat = loopIteration * this.loopBeats + cluster.beat
        const deltaBeats = rawBeat - targetRawBeat
        if (Math.abs(deltaBeats) > goodWindowBeats) {
          continue
        }

        const inProgress = existing !== undefined
        const beatsBetter =
          !bestCandidate ||
          (inProgress && !bestCandidate.inProgress) ||
          (inProgress === bestCandidate.inProgress &&
            Math.abs(deltaBeats) < Math.abs(bestCandidate.deltaBeats))

        if (beatsBetter) {
          bestCandidate = { cluster, loopIteration, key, deltaBeats, inProgress }
        }
      }
    }

    if (!bestCandidate) {
      return {
        grade: 'extra',
        midiNote,
        expectedNotes: [],
        matchedNotes: [],
        missingNotes: [],
        deltaMs: 0,
        rollSpreadMs: 0,
        timing: 'on-time',
        beat: rawBeat,
        loopIteration: baseLoop,
      }
    }

    const deltaMs = beatsToMs(bestCandidate.deltaBeats, bpm)
    const state: PendingClusterState = this.pending.get(bestCandidate.key) ?? {
      cluster: bestCandidate.cluster,
      loopIteration: bestCandidate.loopIteration,
      firstHitBeat: rawBeat,
      matchedHits: new Map(),
    }
    state.matchedHits.set(midiNote, { rawBeat, deltaMs })

    const matchedNotes = Array.from(state.matchedHits.keys()).sort((a, b) => a - b)
    const missingNotes = bestCandidate.cluster.midiNotes.filter(
      (n) => !state.matchedHits.has(n),
    )

    // Still awaiting remaining notes in the chord cluster
    if (missingNotes.length > 0) {
      this.pending.set(bestCandidate.key, state)
      return {
        grade: 'pending',
        clusterId: bestCandidate.cluster.id,
        midiNote,
        expectedNotes: bestCandidate.cluster.midiNotes,
        matchedNotes,
        missingNotes,
        deltaMs,
        rollSpreadMs: beatsToMs(rawBeat - state.firstHitBeat, bpm),
        timing: classifyTiming(deltaMs),
        beat: bestCandidate.cluster.beat,
        loopIteration: bestCandidate.loopIteration,
      }
    }

    // All notes in the chord matched within the timing and roll windows
    this.pending.delete(bestCandidate.key)
    this.resolvedKeys.add(bestCandidate.key)

    const hits = Array.from(state.matchedHits.values())
    const avgDeltaMs = hits.reduce((sum, h) => sum + h.deltaMs, 0) / hits.length
    const minBeat = Math.min(...hits.map((h) => h.rawBeat))
    const maxBeat = Math.max(...hits.map((h) => h.rawBeat))
    const rollSpreadMs = beatsToMs(maxBeat - minBeat, bpm)
    const grade: JudgmentGrade =
      Math.abs(avgDeltaMs) <= this.windows.perfectMs ? 'perfect' : 'good'

    return {
      grade,
      clusterId: bestCandidate.cluster.id,
      midiNote,
      expectedNotes: bestCandidate.cluster.midiNotes,
      matchedNotes,
      missingNotes: [],
      deltaMs: avgDeltaMs,
      rollSpreadMs,
      timing: classifyTiming(avgDeltaMs),
      beat: bestCandidate.cluster.beat,
      loopIteration: bestCandidate.loopIteration,
    }
  }

  // Sweep clusters whose timing window or partial chord-roll window has expired
  collectMisses(rawBeat: number, bpm: number): ChordJudgmentResult[] {
    if (rawBeat < 0) {
      return []
    }

    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const rollWindowBeats = msToBeats(this.chordRollMs, bpm)
    const currentLoop = Math.floor(rawBeat / this.loopBeats)
    const startLoop = Math.max(0, currentLoop - 1)
    const misses: ChordJudgmentResult[] = []

    for (let loopIteration = startLoop; loopIteration <= currentLoop; loopIteration += 1) {
      for (const cluster of this.clusters) {
        const key = `${loopIteration}:${cluster.id}`
        if (this.resolvedKeys.has(key)) {
          continue
        }
        const targetRawBeat = loopIteration * this.loopBeats + cluster.beat
        const partial = this.pending.get(key)
        const timingExpired = rawBeat - targetRawBeat > goodWindowBeats
        const rollExpired =
          partial !== undefined && rawBeat - partial.firstHitBeat > rollWindowBeats

        if (timingExpired || rollExpired) {
          this.pending.delete(key)
          this.resolvedKeys.add(key)
          const matchedNotes = partial
            ? Array.from(partial.matchedHits.keys()).sort((a, b) => a - b)
            : []
          const missingNotes = cluster.midiNotes.filter(
            (n) => !partial?.matchedHits.has(n),
          )
          misses.push({
            grade: 'miss',
            clusterId: cluster.id,
            expectedNotes: cluster.midiNotes,
            matchedNotes,
            missingNotes,
            deltaMs: this.windows.goodMs,
            rollSpreadMs: 0,
            timing: 'late',
            beat: cluster.beat,
            loopIteration,
          })
        }
      }
    }

    return misses
  }

  private rebuildClusters(): void {
    this.clusters = this.allClusters
      .filter((cluster) => {
        if (cluster.role === 'boss') {
          return false
        }
        if (!this.activeParts) {
          return true
        }
        const clusterParts = cluster.parts ?? (cluster.part ? [cluster.part] : [])
        return clusterParts.some((p) => this.activeParts!.has(p))
      })
      .map((cluster) => ({
        ...cluster,
        midiNotes: Array.from(new Set(cluster.midiNotes)).sort((a, b) => a - b),
      }))
      .filter((cluster) => cluster.midiNotes.length > 0)
  }
}
