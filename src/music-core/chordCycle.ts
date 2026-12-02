import type { HarmonyChord } from './fixtures'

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

export function buildChordCycle({
  prefix,
  measures,
  measuresPerChord = 1,
  startChord = 0,
}: {
  prefix: string
  measures: number
  measuresPerChord?: number
  startChord?: number
}): HarmonyChord[] {
  const chords: HarmonyChord[] = []
  let measure = 0
  let chordIndex = 0
  while (measure < measures) {
    const template = EXTENDED_CHORD_PALETTE[(startChord + chordIndex) % EXTENDED_CHORD_PALETTE.length]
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
