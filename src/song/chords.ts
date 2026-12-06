import type { HarmonyChord } from '../music-core'
import { parseChordSymbol } from './keys'
import type { ChordBlock } from './types'

export interface ChordTemplate {
  readonly symbol: string
  readonly rootMidi: number
  readonly intervals: readonly number[]
  readonly color: string
}

// Curated palette of diatonic and color chords aligned with Sonic Bloom's Am/C harmonic world
export const CHORD_PALETTE: readonly ChordTemplate[] = [
  { symbol: 'Am', rootMidi: 57, intervals: [0, 3, 7], color: '#6366f1' },
  { symbol: 'F', rootMidi: 53, intervals: [0, 4, 7], color: '#38bdf8' },
  { symbol: 'C', rootMidi: 60, intervals: [0, 4, 7], color: '#34d399' },
  { symbol: 'G', rootMidi: 55, intervals: [0, 4, 7], color: '#f59e0b' },
  { symbol: 'Dm', rootMidi: 50, intervals: [0, 3, 7], color: '#a855f7' },
  { symbol: 'Em', rootMidi: 52, intervals: [0, 3, 7], color: '#ec4899' },
  { symbol: 'Fmaj7', rootMidi: 53, intervals: [0, 4, 7, 11], color: '#22d3ee' },
  { symbol: 'Am7', rootMidi: 57, intervals: [0, 3, 7, 10], color: '#818cf8' },
  { symbol: 'G7', rootMidi: 55, intervals: [0, 4, 7, 10], color: '#fb923c' },
  { symbol: 'Cadd9', rootMidi: 60, intervals: [0, 4, 7, 14], color: '#10b981' },
]

export const DEFAULT_CHORD_TEMPLATE: ChordTemplate = CHORD_PALETTE[0]

// Find the ChordTemplate matching a chord symbol, parsing arbitrary symbols before falling back to Am
export function findChordTemplate(symbol: string): ChordTemplate {
  return (
    CHORD_PALETTE.find((chord) => chord.symbol === symbol) ??
    parseChordSymbol(symbol) ??
    DEFAULT_CHORD_TEMPLATE
  )
}

// Build a ChordBlock from a template at the given measure range
export function createChordBlock({
  id,
  symbol,
  startMeasure,
  lengthMeasures,
}: {
  readonly id: string
  readonly symbol: string
  readonly startMeasure: number
  readonly lengthMeasures: number
}): ChordBlock {
  const template = findChordTemplate(symbol)
  return {
    id,
    startMeasure,
    lengthMeasures,
    symbol: template.symbol,
    rootMidi: template.rootMidi,
    intervals: template.intervals,
    color: template.color,
  }
}

// Convert a ChordBlock into MIDI notes (bass root an octave below + chord tones) for HarmonyChord
export function chordBlockToHarmonyChord({
  block,
  beatOffset = 0,
  beatsPerMeasure = 4,
}: {
  readonly block: ChordBlock
  readonly beatOffset?: number
  readonly beatsPerMeasure?: number
}): HarmonyChord {
  const bassRoot = Math.max(24, block.rootMidi - 12)
  const chordTones = block.intervals.map((interval) => block.rootMidi + interval)
  return {
    id: block.id,
    beat: block.startMeasure * beatsPerMeasure - beatOffset,
    durationBeats: block.lengthMeasures * beatsPerMeasure,
    symbol: block.symbol,
    midiNotes: [bassRoot, ...chordTones],
    color: block.color,
  }
}

// Find the active ChordBlock covering a given global beat (or null if none covers it)
export function findActiveChordAtBeat({
  chordLane,
  beat,
  beatsPerMeasure = 4,
}: {
  readonly chordLane: readonly ChordBlock[]
  readonly beat: number
  readonly beatsPerMeasure?: number
}): ChordBlock | null {
  for (const chord of chordLane) {
    const startBeat = chord.startMeasure * beatsPerMeasure
    const endBeat = (chord.startMeasure + chord.lengthMeasures) * beatsPerMeasure
    if (beat >= startBeat && beat < endBeat) {
      return chord
    }
  }
  return null
}

// Resolve a chord-tone degree (0=root, 1=3rd, 2=5th, 3=7th, etc.) + octave offset into a MIDI note
export function resolveChordDegreeToMidi({
  chord,
  degree,
  octaveOffset = 0,
  transposeSemitones = 0,
}: {
  readonly chord: Pick<ChordBlock, 'rootMidi' | 'intervals'>
  readonly degree: number
  readonly octaveOffset?: number
  readonly transposeSemitones?: number
}): number {
  const intervals = chord.intervals.length > 0 ? chord.intervals : [0, 4, 7]
  const count = intervals.length
  const wrappedOctaves = Math.floor(degree / count)
  const toneIndex = ((degree % count) + count) % count
  const semitone =
    chord.rootMidi +
    intervals[toneIndex] +
    (wrappedOctaves + octaveOffset) * 12 +
    transposeSemitones
  return Math.max(21, Math.min(108, Math.round(semitone)))
}
