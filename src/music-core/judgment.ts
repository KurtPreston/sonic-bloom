import type { DrumVoice } from './events'
import type { ExpectedDrumNote } from './fixtures'
import { beatsToMs, msToBeats } from './transport'

export type TimingPresetId = 'generous' | 'standard' | 'tight'

export interface TimingWindowsMs {
  readonly perfectMs: number
  readonly goodMs: number
}

export const TIMING_WINDOW_PRESETS: Readonly<
  Record<TimingPresetId, TimingWindowsMs>
> = {
  generous: { perfectMs: 70, goodMs: 145 },
  standard: { perfectMs: 45, goodMs: 105 },
  tight: { perfectMs: 28, goodMs: 75 },
}

export type JudgmentGrade = 'perfect' | 'good' | 'miss' | 'extra'

export type TimingDirection = 'on-time' | 'early' | 'late'

export interface JudgmentResult {
  readonly grade: JudgmentGrade
  readonly voice: DrumVoice
  readonly expectedId?: string
  readonly deltaMs: number
  readonly timing: TimingDirection
  readonly beat: number
  readonly loopIteration: number
  readonly shadowed?: boolean
}

export interface EvaluateHitParams {
  readonly voice: DrumVoice
  readonly rawBeat: number
  readonly bpm: number
}

// Deterministic onset matcher supporting simultaneous hits, early/late detection, misses, and extras
export class OnsetJudge {
  private expected: readonly ExpectedDrumNote[]
  private loopBeats: number
  private windows: TimingWindowsMs
  private resolvedKeys = new Set<string>()

  constructor({
    expected,
    loopBeats,
    windows = TIMING_WINDOW_PRESETS.generous,
  }: {
    expected: readonly ExpectedDrumNote[]
    loopBeats: number
    windows?: TimingWindowsMs
  }) {
    this.expected = expected.filter((note) => note.role !== 'boss')
    this.loopBeats = loopBeats
    this.windows = windows
  }

  setWindows(windows: TimingWindowsMs): void {
    this.windows = windows
  }

  setFixture(expected: readonly ExpectedDrumNote[], loopBeats: number): void {
    this.expected = expected.filter((note) => note.role !== 'boss')
    this.loopBeats = loopBeats
    this.resolvedKeys.clear()
  }

  reset(): void {
    this.resolvedKeys.clear()
  }

  // Match a performed drum hit against the closest unresolved expected note of the same voice
  evaluateHit({ voice, rawBeat, bpm }: EvaluateHitParams): JudgmentResult {
    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const baseLoop = Math.max(0, Math.floor(rawBeat / this.loopBeats))

    // Check current, previous, and next loop iteration to handle hits near loop wrap boundaries
    const candidateLoops = [Math.max(0, baseLoop - 1), baseLoop, baseLoop + 1]
    const uniqueLoops = Array.from(new Set(candidateLoops))

    let bestMatch: {
      note: ExpectedDrumNote
      loopIteration: number
      key: string
      deltaBeats: number
    } | null = null

    for (const loopIteration of uniqueLoops) {
      for (const note of this.expected) {
        if (note.voice !== voice) {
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
        voice,
        deltaMs: 0,
        timing: 'on-time',
        beat: rawBeat,
        loopIteration: baseLoop,
      }
    }

    this.resolvedKeys.add(bestMatch.key)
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
      loopIteration: bestMatch.loopIteration,
    }
  }

  // Sweep any expected notes whose late window has expired without a matching hit
  collectMisses(rawBeat: number, bpm: number): JudgmentResult[] {
    if (rawBeat < 0) {
      return []
    }

    const goodWindowBeats = msToBeats(this.windows.goodMs, bpm)
    const currentLoop = Math.floor(rawBeat / this.loopBeats)
    const startLoop = Math.max(0, currentLoop - 1)
    const misses: JudgmentResult[] = []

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
            voice: note.voice,
            expectedId: note.id,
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
}
