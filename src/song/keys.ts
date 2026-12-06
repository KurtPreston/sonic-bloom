import type { ChordTemplate } from './chords'
import type { KeyTonic, MusicalMode, SongKey } from './types'

export interface MusicalModeDefinition {
  readonly id: MusicalMode
  readonly label: string
  readonly shortLabel: string
  readonly intervals: readonly [number, number, number, number, number, number, number]
}

export interface KeyChordOption {
  readonly template: ChordTemplate
  readonly roman: string
  readonly degree: number
  readonly category: 'triad' | 'seventh'
}

// 12 chromatic tonics in standard practical spellings
export const KEY_TONICS: readonly KeyTonic[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
]

// 7 diatonic church modes plus harmonic and melodic minor
export const MUSICAL_MODES: readonly MusicalModeDefinition[] = [
  { id: 'major', label: 'Major (Ionian)', shortLabel: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', label: 'Minor (Aeolian)', shortLabel: 'Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', label: 'Dorian', shortLabel: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', label: 'Phrygian', shortLabel: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', label: 'Lydian', shortLabel: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', label: 'Mixolydian', shortLabel: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locrian', label: 'Locrian', shortLabel: 'Locrian', intervals: [0, 1, 3, 5, 6, 8, 10] },
  {
    id: 'harmonic-minor',
    label: 'Harmonic Minor',
    shortLabel: 'Harm Minor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
  {
    id: 'melodic-minor',
    label: 'Melodic Minor',
    shortLabel: 'Mel Minor',
    intervals: [0, 2, 3, 5, 7, 9, 11],
  },
]

const NOTE_NAME_TO_PC: Readonly<Record<string, number>> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
}

const SHARP_NAMES: readonly string[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
]

const FLAT_NAMES: readonly string[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
]

// Consistent color per pitch class aligned with existing CHORD_PALETTE accents
const PITCH_CLASS_COLORS: readonly string[] = [
  '#34d399', // C
  '#14b8a6', // C#/Db
  '#a855f7', // D
  '#c084fc', // D#/Eb
  '#ec4899', // E
  '#38bdf8', // F
  '#0ea5e9', // F#/Gb
  '#f59e0b', // G
  '#fb923c', // G#/Ab
  '#6366f1', // A
  '#818cf8', // A#/Bb
  '#f43f5e', // B
]

const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const
const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'] as const

const QUALITY_TO_INTERVALS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  maj7: [0, 4, 7, 11],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
  mMaj7: [0, 3, 7, 11],
  'maj7#5': [0, 4, 8, 11],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
}

// Convert a pitch class (0-11) to a comfortable middle-register MIDI root matching CHORD_PALETTE
function pitchClassToRootMidi(pc: number): number {
  const normalized = ((pc % 12) + 12) % 12
  return normalized === 0 ? 60 : 48 + normalized
}

// Decide whether flat spelling is more natural for the given tonic and mode
function prefersFlatSpelling(key: SongKey): boolean {
  if (key.tonic.includes('b')) {
    return true
  } else if (key.tonic.includes('#')) {
    return false
  }
  const flatNaturalTonics: Readonly<Record<MusicalMode, readonly KeyTonic[]>> = {
    major: ['F'],
    minor: ['C', 'D', 'F', 'G'],
    dorian: ['C', 'F', 'G'],
    phrygian: ['C', 'D', 'F', 'G', 'A'],
    lydian: [],
    mixolydian: ['C', 'F'],
    locrian: ['C', 'D', 'E', 'F', 'G', 'A'],
    'harmonic-minor': ['C', 'D', 'F', 'G'],
    'melodic-minor': ['C', 'D', 'F', 'G'],
  }
  return flatNaturalTonics[key.mode].includes(key.tonic)
}

function getModeDefinition(mode: MusicalMode): MusicalModeDefinition {
  return MUSICAL_MODES.find((m) => m.id === mode) ?? MUSICAL_MODES[0]
}

// Format a SongKey for compact UI labels (e.g. "A Minor", "D Dorian")
export function formatSongKey(key: SongKey): string {
  const modeDef = getModeDefinition(key.mode)
  return `${key.tonic} ${modeDef.shortLabel}`
}

// Classify a triad's interval pair (3rd, 5th) into its chord suffix and Roman numeral casing
function classifyTriad(third: number, fifth: number): {
  readonly suffix: string
  readonly uppercase: boolean
  readonly romanSuffix: string
} {
  if (third === 4 && fifth === 7) {
    return { suffix: '', uppercase: true, romanSuffix: '' }
  } else if (third === 3 && fifth === 7) {
    return { suffix: 'm', uppercase: false, romanSuffix: '' }
  } else if (third === 3 && fifth === 6) {
    return { suffix: 'dim', uppercase: false, romanSuffix: '°' }
  } else if (third === 4 && fifth === 8) {
    return { suffix: 'aug', uppercase: true, romanSuffix: '+' }
  }
  return { suffix: '', uppercase: third >= 4, romanSuffix: '' }
}

// Classify a seventh chord's intervals (3rd, 5th, 7th) into its suffix and Roman numeral suffix
function classifySeventh({
  third,
  fifth,
  seventh,
}: {
  readonly third: number
  readonly fifth: number
  readonly seventh: number
}): {
  readonly suffix: string
  readonly uppercase: boolean
  readonly romanSuffix: string
} {
  if (third === 4 && fifth === 7 && seventh === 11) {
    return { suffix: 'maj7', uppercase: true, romanSuffix: 'maj7' }
  } else if (third === 4 && fifth === 7 && seventh === 10) {
    return { suffix: '7', uppercase: true, romanSuffix: '7' }
  } else if (third === 3 && fifth === 7 && seventh === 10) {
    return { suffix: 'm7', uppercase: false, romanSuffix: '7' }
  } else if (third === 3 && fifth === 6 && seventh === 10) {
    return { suffix: 'm7b5', uppercase: false, romanSuffix: 'ø7' }
  } else if (third === 3 && fifth === 6 && seventh === 9) {
    return { suffix: 'dim7', uppercase: false, romanSuffix: '°7' }
  } else if (third === 3 && fifth === 7 && seventh === 11) {
    return { suffix: 'mMaj7', uppercase: false, romanSuffix: 'maj7' }
  } else if (third === 4 && fifth === 8 && seventh === 11) {
    return { suffix: 'maj7#5', uppercase: true, romanSuffix: '+maj7' }
  }
  return { suffix: '7', uppercase: third >= 4, romanSuffix: '7' }
}

// Generate all 7 diatonic triads and 7 diatonic seventh chords for any tonic + mode
export function getDiatonicChordsForKey(key: SongKey): KeyChordOption[] {
  const tonicPc = NOTE_NAME_TO_PC[key.tonic] ?? 0
  const scale = getModeDefinition(key.mode).intervals
  const noteNames = prefersFlatSpelling(key) ? FLAT_NAMES : SHARP_NAMES

  const triads: KeyChordOption[] = []
  const sevenths: KeyChordOption[] = []

  // Stack scale thirds for each of the 7 degrees
  for (let degree = 0; degree < 7; degree++) {
    const rootInterval = scale[degree]
    const rootPc = (tonicPc + rootInterval) % 12
    const rootName = noteNames[rootPc]
    const rootMidi = pitchClassToRootMidi(rootPc)
    const color = PITCH_CLASS_COLORS[rootPc]

    const third = (scale[(degree + 2) % 7] - rootInterval + 12) % 12
    const fifth = (scale[(degree + 4) % 7] - rootInterval + 12) % 12
    const seventh = (scale[(degree + 6) % 7] - rootInterval + 12) % 12

    const triadInfo = classifyTriad(third, fifth)
    const triadRoman =
      (triadInfo.uppercase ? ROMAN_UPPER[degree] : ROMAN_LOWER[degree]) +
      triadInfo.romanSuffix

    triads.push({
      degree,
      category: 'triad',
      roman: triadRoman,
      template: {
        symbol: `${rootName}${triadInfo.suffix}`,
        rootMidi,
        intervals: [0, third, fifth],
        color,
      },
    })

    const seventhInfo = classifySeventh({ third, fifth, seventh })
    const seventhRoman =
      (seventhInfo.uppercase ? ROMAN_UPPER[degree] : ROMAN_LOWER[degree]) +
      seventhInfo.romanSuffix

    sevenths.push({
      degree,
      category: 'seventh',
      roman: seventhRoman,
      template: {
        symbol: `${rootName}${seventhInfo.suffix}`,
        rootMidi,
        intervals: [0, third, fifth, seventh],
        color,
      },
    })
  }

  return [...triads, ...sevenths]
}

// Return the tonic triad symbol for a song's key (or 'Am' when no key is set)
export function getDefaultChordSymbolForKey(key?: SongKey): string {
  if (!key) {
    return 'Am'
  }
  const diatonic = getDiatonicChordsForKey(key)
  return diatonic[0]?.template.symbol ?? 'Am'
}

// Parse an arbitrary chord symbol (e.g. "F#m7", "Bbmaj7", "C#dim", "Cadd9") into a ChordTemplate
export function parseChordSymbol(symbol: string): ChordTemplate | null {
  const match = /^([A-G][#b]?)(.*)$/.exec(symbol.trim())
  if (!match) {
    return null
  }
  const rootName = match[1]
  const quality = match[2]
  const rootPc = NOTE_NAME_TO_PC[rootName]
  const intervals = QUALITY_TO_INTERVALS[quality]
  if (rootPc === undefined || !intervals) {
    return null
  }
  return {
    symbol: `${rootName}${quality}`,
    rootMidi: pitchClassToRootMidi(rootPc),
    intervals,
    color: PITCH_CLASS_COLORS[rootPc],
  }
}

const ALL_CHORD_QUALITIES: readonly string[] = [
  '',
  'm',
  '7',
  'maj7',
  'm7',
  'dim',
  'm7b5',
  'aug',
  'add9',
]

// Build a full chromatic list of common chords across all 12 roots for unfiltered chord selection
export function getAllChordTemplates(): ChordTemplate[] {
  const templates: ChordTemplate[] = []
  for (const tonic of KEY_TONICS) {
    const rootPc = NOTE_NAME_TO_PC[tonic]
    const rootMidi = pitchClassToRootMidi(rootPc)
    const color = PITCH_CLASS_COLORS[rootPc]
    for (const quality of ALL_CHORD_QUALITIES) {
      templates.push({
        symbol: `${tonic}${quality}`,
        rootMidi,
        intervals: QUALITY_TO_INTERVALS[quality],
        color,
      })
    }
  }
  return templates
}
