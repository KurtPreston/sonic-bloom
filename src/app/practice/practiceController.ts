import {
  SheetMusicSession,
  findPlayerStream,
  type HandLock,
  type SheetMusicAttemptOutcome,
  type SheetMusicNoteResult,
  type SheetMusicSnapshot,
} from '../../game/sheetMusic'
import type {
  DifficultyMode,
  SectionInstrumentStream,
  SongChart,
  SongSection,
} from '../../music-core'
import type { NoteJudgmentState } from '../../visual/grandStaff'

export const DEFAULT_COUNT_IN_BEATS = 4

// Audio sink for guide (inactive-hand) notes and the metronome; implemented over the Web Audio engines
export interface PracticeAudio {
  startGuideNote(midiNote: number): void
  stopGuideNote(midiNote: number): void
  click(accented: boolean): void
  stopAll(): void
}

export interface PracticeControllerOptions {
  readonly chart: SongChart
  readonly audio: PracticeAudio
  readonly sectionIndex?: number
  readonly countInBeats?: number
}

export interface PracticeSettings {
  readonly handLock: HandLock | null
  readonly difficulty: DifficultyMode
  readonly adaptiveEnabled: boolean
  readonly tempoOverrideBpm: number | null
  readonly metronome: boolean
  readonly guideNotes: boolean
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  handLock: null,
  difficulty: 'learn',
  adaptiveEnabled: true,
  tempoOverrideBpm: null,
  metronome: true,
  guideNotes: true,
}

// Sections that contain a pitched player stream, i.e. that can be practiced on the grand staff
export function listPracticeSections(chart: SongChart): SongSection[] {
  return chart.sections.filter((section) => findPlayerStream({ section }) !== undefined)
}

// Map session cluster states onto per-note judgment colors for the grand staff
export function buildJudgments(
  snapshot: SheetMusicSnapshot,
  stream: SectionInstrumentStream | undefined,
): Record<string, NoteJudgmentState> {
  const judgments: Record<string, NoteJudgmentState> = {}
  const notes = stream?.pitched ?? []
  for (const { cluster, status, matchedNotes } of snapshot.clusters) {
    let state: NoteJudgmentState = 'upcoming'
    if (status === 'hit') {
      state = 'perfect'
    } else if (status === 'missed') {
      state = 'miss'
    } else if (status === 'active') {
      state = 'pending'
    }
    for (const note of notes) {
      if (Math.abs(note.beat - cluster.beat) < 1e-6 && cluster.midiNotes.includes(note.midiNote)) {
        const partial = status === 'active' && matchedNotes.includes(note.midiNote)
        judgments[note.id] = partial ? 'good' : state
      }
    }
  }
  return judgments
}

// Convert a session measure chunk to the canvas's end-exclusive measure range
export function chunkToCanvasRange(
  chunk: SheetMusicSnapshot['chunk'],
): { readonly startMeasure: number; readonly endMeasure: number } | undefined {
  return chunk
    ? { startMeasure: chunk.startMeasure, endMeasure: chunk.startMeasure + chunk.lengthMeasures }
    : undefined
}

// Consecutive hit chords ending at the most recently resolved chord of the current attempt
export function currentHitStreak(snapshot: SheetMusicSnapshot): number {
  const resolved = snapshot.clusters
    .filter((state) => state.status === 'hit' || state.status === 'missed')
    .sort((a, b) => a.cluster.beat - b.cluster.beat)
  let streak = 0
  for (let i = resolved.length - 1; i >= 0 && resolved[i].status === 'hit'; i -= 1) {
    streak += 1
  }
  return streak
}

// Beat-clock driver around SheetMusicSession: count-in, metronome, guide notes, and live grading
export class PracticeController {
  readonly chart: SongChart
  private readonly audio: PracticeAudio
  private readonly countInBeats: number
  private session: SheetMusicSession
  private settings: PracticeSettings = DEFAULT_PRACTICE_SETTINGS
  private sectionIndex: number | undefined
  private beat = 0
  private playing = false
  private lastAttemptStart = 0
  private clickedThrough = 0
  private readonly guideEnds = new Map<number, number>()

  constructor({ chart, audio, sectionIndex, countInBeats = DEFAULT_COUNT_IN_BEATS }: PracticeControllerOptions) {
    this.chart = chart
    this.audio = audio
    this.countInBeats = countInBeats
    this.sectionIndex = sectionIndex
    this.session = this.buildSession()
    this.beat = -this.countInBeats
    this.clickedThrough = this.beat - 1
  }

  isPlaying(): boolean {
    return this.playing
  }

  getBeat(): number {
    return this.beat
  }

  getSettings(): PracticeSettings {
    return this.settings
  }

  getSnapshot(): SheetMusicSnapshot {
    return this.session.getSnapshot()
  }

  // Attempt-local playhead beat (negative during the count-in), or null once complete
  getPlayheadBeat(): number | null {
    const snapshot = this.session.getSnapshot()
    return snapshot.complete ? null : this.beat - snapshot.attemptStartBeat
  }

  getCurrentSection(): SongSection | undefined {
    const index = this.session.getSnapshot().sectionIndex
    return this.chart.sections.find((section) => section.index === index)
  }

  play(): void {
    if (this.session.getSnapshot().complete) {
      this.restart()
    }
    this.playing = true
  }

  pause(): void {
    this.playing = false
    this.releaseGuides()
  }

  // Rebuild the session (optionally in another section) and wait at the start of its count-in
  restart(sectionIndex: number | undefined = this.sectionIndex): void {
    this.releaseGuides()
    this.sectionIndex = sectionIndex
    this.session = this.buildSession()
    this.beat = -this.countInBeats
    this.clickedThrough = this.beat - 1
    this.lastAttemptStart = 0
    this.playing = false
  }

  updateSettings(patch: Partial<PracticeSettings>): void {
    const previous = this.settings
    const nextDifficulty: DifficultyMode =
      patch.difficulty !== undefined
        ? patch.difficulty
        : patch.adaptiveEnabled !== undefined
          ? patch.adaptiveEnabled
            ? 'learn'
            : 'hardcore'
          : previous.difficulty
    const nextAdaptive =
      patch.adaptiveEnabled !== undefined
        ? patch.adaptiveEnabled
        : nextDifficulty === 'learn'
    const next: PracticeSettings = {
      ...previous,
      ...patch,
      difficulty: nextDifficulty,
      adaptiveEnabled: nextAdaptive,
    }
    this.settings = next
    if (next.handLock !== previous.handLock) {
      this.session.setHandLock(next.handLock)
    }
    if (next.difficulty !== previous.difficulty) {
      this.session.setDifficulty(next.difficulty)
    } else if (next.adaptiveEnabled !== previous.adaptiveEnabled) {
      this.session.setAdaptiveEnabled(next.adaptiveEnabled)
    }
    if (next.tempoOverrideBpm !== previous.tempoOverrideBpm) {
      this.session.setTempoOverride(next.tempoOverrideBpm)
    }
    if (!next.guideNotes) {
      this.releaseGuides()
    }
  }

  // Grade a performed pitched note at the current beat; ignored while paused or counting in
  // ageMs backdates the note to when it was physically played
  noteOn(midiNote: number, ageMs = 0): SheetMusicNoteResult {
    if (!this.playing || this.beat < 0) {
      return null
    }
    const bpm = this.session.getSnapshot().effectiveBpm
    const age = Math.max(0, Math.min(150, ageMs))
    return this.session.noteOn({ midiNote, rawBeat: this.beat - (age / 1000) * (bpm / 60) })
  }

  // Advance the beat clock by dtSec at the current effective BPM; returns finished attempts
  tick(dtSec: number): SheetMusicAttemptOutcome[] {
    if (!this.playing || dtSec <= 0) {
      return []
    }
    const previous = this.beat
    const bpm = this.session.getSnapshot().effectiveBpm
    this.beat += (dtSec * bpm) / 60

    // Only feed the session once the count-in is over
    const outcomes = this.beat >= 0 ? this.session.advance(this.beat) : []
    const snapshot = this.session.getSnapshot()
    this.scheduleAudio({ previous, snapshot })
    if (snapshot.complete) {
      this.pause()
    }
    return outcomes
  }

  dispose(): void {
    this.playing = false
    this.audio.stopAll()
    this.guideEnds.clear()
  }

  private buildSession(): SheetMusicSession {
    const session = new SheetMusicSession({
      chart: this.chart,
      difficulty: this.settings.difficulty,
      ...(this.sectionIndex !== undefined ? { sectionIndex: this.sectionIndex } : {}),
    })
    session.setHandLock(this.settings.handLock)
    if (this.settings.adaptiveEnabled !== (this.settings.difficulty === 'learn')) {
      session.setAdaptiveEnabled(this.settings.adaptiveEnabled)
    }
    session.setTempoOverride(this.settings.tempoOverrideBpm)
    return session
  }

  // Fire metronome clicks and guide-note starts/stops for beats crossed since the last tick
  private scheduleAudio({
    previous,
    snapshot,
  }: {
    readonly previous: number
    readonly snapshot: SheetMusicSnapshot
  }): void {
    const attemptChanged = snapshot.attemptStartBeat !== this.lastAttemptStart
    if (attemptChanged) {
      this.releaseGuides()
    }
    this.lastAttemptStart = snapshot.attemptStartBeat
    const from = attemptChanged ? Math.min(previous, snapshot.attemptStartBeat) : previous

    const beatsPerMeasure = this.chart.beatsPerMeasure || 4
    for (let n = this.clickedThrough + 1; n <= this.beat; n += 1) {
      const local = n - snapshot.attemptStartBeat
      if (this.settings.metronome) {
        this.audio.click(((local % beatsPerMeasure) + beatsPerMeasure) % beatsPerMeasure === 0)
      }
    }
    this.clickedThrough = Math.max(this.clickedThrough, Math.floor(this.beat))

    if (!this.settings.guideNotes) {
      return
    }
    for (const [midiNote, endBeat] of this.guideEnds) {
      if (this.beat >= endBeat) {
        this.audio.stopGuideNote(midiNote)
        this.guideEnds.delete(midiNote)
      }
    }
    for (const note of snapshot.backingNotes) {
      const start = snapshot.attemptStartBeat + note.beat
      if (start >= from && start < this.beat) {
        this.audio.startGuideNote(note.midiNote)
        this.guideEnds.set(note.midiNote, start + Math.max(0.1, note.durationBeats ?? 0.5))
      }
    }
  }

  private releaseGuides(): void {
    for (const midiNote of this.guideEnds.keys()) {
      this.audio.stopGuideNote(midiNote)
    }
    this.guideEnds.clear()
  }
}
