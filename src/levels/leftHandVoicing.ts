import type { ChordBlock, PianoRollNote } from '../song/types'

const BASS_LOW = 36
const BASS_HIGH = 47
const VOICING_LOW = 48
const VOICING_HIGH = 59

// Fold a pitch into [low, high] by octave shifts so voicings stay in a playable left-hand range
function foldIntoRange(midi: number, low: number, high: number): number {
  let value = midi
  while (value > high) {
    value -= 12
  }
  while (value < low) {
    value += 12
  }
  return value
}

// Guide tones (3rd/5th/7th, extensions folded) voiced as a compact left-hand shell
export function chordVoicingMidi(chord: ChordBlock): number[] {
  const tones = chord.intervals
    .filter((interval) => interval % 12 !== 0)
    .map((interval) => foldIntoRange(chord.rootMidi + interval, VOICING_LOW, VOICING_HIGH))
  return [...new Set(tones)].sort((a, b) => a - b)
}

export interface LeftHandVoicingOptions {
  readonly chordLane: readonly ChordBlock[]
  readonly beatsPerMeasure: number
  readonly idPrefix?: string
}

// Synthesize left-hand notes from a chord lane: a bass root on the chord start,
// then a guide-tone voicing stab (on beat 2 when the chord lasts long enough)
export function synthesizeLeftHandFromChords(options: LeftHandVoicingOptions): PianoRollNote[] {
  const { chordLane, beatsPerMeasure, idPrefix = 'lh' } = options
  const notes: PianoRollNote[] = []
  for (const chord of chordLane) {
    const startBeat = chord.startMeasure * beatsPerMeasure
    const lengthBeats = chord.lengthMeasures * beatsPerMeasure
    const stabOffset = lengthBeats >= 2 ? 1 : 0
    const bassBeats = stabOffset > 0 ? stabOffset : lengthBeats
    const stabBeats = lengthBeats - stabOffset

    // Bass root
    notes.push({
      id: `${idPrefix}-${notes.length + 1}`,
      beat: startBeat,
      durationBeats: bassBeats,
      midiNote: foldIntoRange(chord.rootMidi, BASS_LOW, BASS_HIGH),
      velocity: 0.8,
      part: 'left',
    })

    // Guide-tone voicing
    for (const midiNote of chordVoicingMidi(chord)) {
      notes.push({
        id: `${idPrefix}-${notes.length + 1}`,
        beat: startBeat + stabOffset,
        durationBeats: stabBeats,
        midiNote,
        velocity: 0.7,
        part: 'left',
      })
    }
  }
  return notes
}
