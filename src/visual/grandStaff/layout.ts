import type { ExpectedPitchedNote, HarmonyChord } from '../../music-core'

export type StaffId = 'treble' | 'bass'
export type NoteDurationStyle = 'whole' | 'half' | 'quarter' | 'eighth'
export type StemDirection = 'up' | 'down'
export type NoteJudgmentState = 'upcoming' | 'pending' | 'perfect' | 'good' | 'miss'

export const MIDDLE_C = 60

const LETTER_STEPS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const SHARP_PITCH_CLASSES = new Set([1, 3, 6, 8, 10])
const LETTER_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B']

// Diatonic step (octave * 7 + letter) of each staff's bottom line: E4 and G2
const STAFF_BASE_STEP: Record<StaffId, number> = { treble: 30, bass: 18 }
const TOP_LINE_POSITION = 8

const RIGHT_HAND_PARTS = new Set(['rh', 'right', 'right-hand', 'treble', 'r'])
const LEFT_HAND_PARTS = new Set(['lh', 'left', 'left-hand', 'bass', 'l'])

export interface StaffPosition {
  readonly step: number
  readonly accidental: 'sharp' | null
  readonly name: string
}

// Convert a MIDI pitch to an absolute diatonic step (sharps spell black keys)
export function midiToStaffPosition(midi: number): StaffPosition {
  const pitchClass = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const letter = LETTER_STEPS[pitchClass]
  const sharp = SHARP_PITCH_CLASSES.has(pitchClass)
  return {
    step: octave * 7 + letter,
    accidental: sharp ? 'sharp' : null,
    name: `${LETTER_NAMES[letter]}${sharp ? '#' : ''}${octave}`,
  }
}

// Half-space offset from a staff's bottom line (0 = bottom line, 8 = top line)
export function staffLinePosition(midi: number, staff: StaffId): number {
  return midiToStaffPosition(midi).step - STAFF_BASE_STEP[staff]
}

// Even positions outside the five lines that need a ledger line through the note
export function ledgerPositions(position: number): number[] {
  const ledgers: number[] = []
  if (position < 0) {
    for (let p = -2; p >= position; p -= 2) {
      ledgers.push(p)
    }
  } else if (position > TOP_LINE_POSITION) {
    for (let p = TOP_LINE_POSITION + 2; p <= position; p += 2) {
      ledgers.push(p)
    }
  }
  return ledgers
}

export function staffForNote(note: { midiNote: number; part?: string }): StaffId {
  const part = note.part?.toLowerCase()
  if (part && RIGHT_HAND_PARTS.has(part)) {
    return 'treble'
  }
  if (part && LEFT_HAND_PARTS.has(part)) {
    return 'bass'
  }
  return note.midiNote >= MIDDLE_C ? 'treble' : 'bass'
}

export function durationStyle(durationBeats: number): NoteDurationStyle {
  if (durationBeats >= 4) {
    return 'whole'
  }
  if (durationBeats >= 2) {
    return 'half'
  }
  return durationBeats >= 1 ? 'quarter' : 'eighth'
}

export interface LayoutNote {
  readonly id: string
  readonly midiNote: number
  readonly beat: number
  readonly x: number
  readonly staff: StaffId
  readonly position: number
  readonly accidental: 'sharp' | null
  readonly ledgers: readonly number[]
  readonly duration: NoteDurationStyle
  readonly displaced: boolean
  readonly backing: boolean
}

export interface LayoutChordGroup {
  readonly id: string
  readonly staff: StaffId
  readonly beat: number
  readonly x: number
  readonly duration: NoteDurationStyle
  readonly stem: StemDirection | null
  readonly noteIds: readonly string[]
  readonly lowPosition: number
  readonly highPosition: number
}

export interface LayoutBarline {
  readonly measure: number
  readonly beat: number
  readonly x: number
}

export interface LayoutChordLabel {
  readonly id: string
  readonly symbol: string
  readonly x: number
}

export interface LayoutChunk {
  readonly startMeasure: number
  readonly endMeasure: number
  readonly x0: number
  readonly x1: number
}

export interface GrandStaffLayoutOptions {
  readonly notes: readonly ExpectedPitchedNote[]
  readonly chords?: readonly HarmonyChord[]
  readonly beatsPerMeasure?: number
  readonly totalBeats: number
  readonly left: number
  readonly right: number
  // Zero-based measure indices (end exclusive) highlighted as the active chunk
  readonly chunk?: { readonly startMeasure: number; readonly endMeasure: number }
}

export interface GrandStaffLayout {
  readonly notes: readonly LayoutNote[]
  readonly groups: readonly LayoutChordGroup[]
  readonly barlines: readonly LayoutBarline[]
  readonly chordLabels: readonly LayoutChordLabel[]
  readonly chunk: LayoutChunk | null
  readonly left: number
  readonly right: number
  readonly totalBeats: number
  readonly beatToX: (beat: number) => number
}

interface RawNote {
  readonly id: string
  readonly midiNote: number
  readonly beat: number
  readonly durationBeats: number
  readonly part?: string
  readonly backing: boolean
}

// Backing chords only draw as notation when the stream has no explicit notes
function collectRawNotes(
  notes: readonly ExpectedPitchedNote[],
  chords: readonly HarmonyChord[],
): RawNote[] {
  if (notes.length > 0) {
    return notes.map((n) => ({ ...n, backing: false }))
  }
  return chords.flatMap((chord) =>
    chord.midiNotes.map((midiNote) => ({
      id: `${chord.id}:${midiNote}`,
      midiNote,
      beat: chord.beat,
      durationBeats: chord.durationBeats,
      backing: true,
    })),
  )
}

// Seconds inside a chord share a stem, so alternate notes sit on the opposite side
function displacedIds(sorted: readonly LayoutNote[]): Set<string> {
  const displaced = new Set<string>()
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]
    const adjacent = sorted[i].position - prev.position === 1
    if (adjacent && !displaced.has(prev.id)) {
      displaced.add(sorted[i].id)
    }
  }
  return displaced
}

function stemFor(duration: NoteDurationStyle, positions: readonly number[]): StemDirection | null {
  if (duration === 'whole') {
    return null
  }
  const mean = positions.reduce((sum, p) => sum + p, 0) / positions.length
  return mean >= 4 ? 'down' : 'up'
}

function toLayoutNote(m: RawNote, staff: StaffId, x: number): LayoutNote {
  const position = staffLinePosition(m.midiNote, staff)
  return {
    id: m.id,
    midiNote: m.midiNote,
    beat: m.beat,
    x,
    staff,
    position,
    accidental: midiToStaffPosition(m.midiNote).accidental,
    ledgers: ledgerPositions(position),
    duration: durationStyle(m.durationBeats),
    displaced: false,
    backing: m.backing,
  }
}

function buildGroups(
  raw: readonly RawNote[],
  beatToX: (beat: number) => number,
): { notes: LayoutNote[]; groups: LayoutChordGroup[] } {
  const buckets = new Map<string, { staff: StaffId; members: RawNote[] }>()
  for (const note of raw) {
    const staff = staffForNote(note)
    const key = `${staff}@${note.beat}`
    const bucket = buckets.get(key) ?? { staff, members: [] }
    bucket.members.push(note)
    buckets.set(key, bucket)
  }

  const notes: LayoutNote[] = []
  const groups: LayoutChordGroup[] = []
  for (const { staff, members } of buckets.values()) {
    const beat = members[0].beat
    const x = beatToX(beat)
    const duration = durationStyle(Math.min(...members.map((m) => m.durationBeats)))
    const sorted = members
      .map((m) => toLayoutNote(m, staff, x))
      .sort((a, b) => a.position - b.position)
    const displaced = displacedIds(sorted)
    const placed = sorted.map((n) => ({ ...n, displaced: displaced.has(n.id) }))
    const positions = placed.map((n) => n.position)
    notes.push(...placed)
    groups.push({
      id: `${staff}-${beat}`,
      staff,
      beat,
      x,
      duration,
      stem: stemFor(duration, positions),
      noteIds: placed.map((n) => n.id),
      lowPosition: positions[0],
      highPosition: positions[positions.length - 1],
    })
  }
  groups.sort((a, b) => a.beat - b.beat)
  return { notes, groups }
}

export function layoutGrandStaff(options: GrandStaffLayoutOptions): GrandStaffLayout {
  const { totalBeats, left, right, chunk } = options
  const beatsPerMeasure = options.beatsPerMeasure ?? 4
  const span = Math.max(1, totalBeats)
  const beatToX = (beat: number): number => left + (beat / span) * (right - left)

  const { notes, groups } = buildGroups(
    collectRawNotes(options.notes, options.chords ?? []),
    beatToX,
  )

  // One barline at the end of every measure, the last doubling as the closing line
  const barlines: LayoutBarline[] = []
  const measureCount = Math.ceil(span / beatsPerMeasure)
  for (let m = 1; m <= measureCount; m += 1) {
    const beat = Math.min(m * beatsPerMeasure, span)
    barlines.push({ measure: m, beat, x: beatToX(beat) })
  }

  const chordLabels = (options.chords ?? []).map((c) => ({
    id: c.id,
    symbol: c.symbol,
    x: beatToX(c.beat),
  }))

  const chunkLayout = chunk
    ? {
        startMeasure: chunk.startMeasure,
        endMeasure: chunk.endMeasure,
        x0: beatToX(chunk.startMeasure * beatsPerMeasure),
        x1: beatToX(Math.min(chunk.endMeasure * beatsPerMeasure, span)),
      }
    : null

  return {
    notes,
    groups,
    barlines,
    chordLabels,
    chunk: chunkLayout,
    left,
    right,
    totalBeats: span,
    beatToX,
  }
}
