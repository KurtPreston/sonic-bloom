import { buildChordCycle } from './chordCycle'
import type { DrumVoice } from './events'
import type { ExpectedDrumNote } from './fixtures'
import type { CrescendoIntensity, SongChart, SongSection } from './songCharts'

// One bar of a drum pattern: beat offsets (0-based quarter notes) per voice
type BarPattern = Partial<Record<DrumVoice, readonly number[]>>

// Basic rock beat: kick on 1 and 3, snare on 2 and 4
const BASIC_BEAT: BarPattern = {
  kick: [0, 2],
  snare: [1, 3],
}

// Push beat: adds a kick on the "and" of 2 and a snare pickup on the "and" of 4
const PUSH_BEAT: BarPattern = {
  kick: [0, 1.5, 2],
  snare: [1, 3, 3.5],
}

const HAT_EIGHTHS: readonly number[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]

// Keep only the listed voices from a bar pattern, optionally layering 8th-note hats
function layer({
  pattern,
  voices,
  hats = false,
}: {
  pattern: BarPattern
  voices: readonly DrumVoice[]
  hats?: boolean
}): BarPattern {
  const bar: BarPattern = {}
  for (const voice of voices) {
    bar[voice] = pattern[voice] ?? []
  }
  if (hats) {
    bar['hihat-closed'] = HAT_EIGHTHS
  }
  return bar
}

// Expand a list of bars into sorted, uniquely-identified player notes
function buildNotes({
  prefix,
  bars,
}: {
  prefix: string
  bars: readonly BarPattern[]
}): ExpectedDrumNote[] {
  const notes: ExpectedDrumNote[] = []
  bars.forEach((bar, m) => {
    for (const [voice, beats] of Object.entries(bar) as [DrumVoice, number[]][]) {
      for (const offset of beats) {
        notes.push({
          id: '',
          beat: m * 4 + offset,
          voice,
          role: 'player',
          accent: offset === 0 || voice === 'snare',
        })
      }
    }
  })

  // Sort chronologically, then assign stable ids
  notes.sort((a, b) => a.beat - b.beat)
  return notes.map((n, i) => ({ ...n, id: `${prefix}-n-${i + 1}` }))
}

interface StepSpec {
  readonly id: string
  readonly group: string
  readonly title: string
  readonly intensity: CrescendoIntensity
  readonly bars: readonly BarPattern[]
}

// Turn a curriculum step into a groove section; harmony keeps moving across steps
function buildStep({ spec, index, chordStart }: { spec: StepSpec; index: number; chordStart: number }): SongSection {
  const measures = spec.bars.length
  return {
    id: spec.id,
    index,
    title: spec.title,
    group: spec.group,
    kind: 'groove',
    measures,
    phraseMeasures: measures,
    totalBeats: measures * 4,
    passThreshold: 0.7,
    intensity: spec.intensity,
    expectedDrums: buildNotes({ prefix: spec.id, bars: spec.bars }),
    chords: buildChordCycle({ prefix: spec.id, measures, startChord: chordStart }),
  }
}

const repeat = (bars: readonly BarPattern[], times: number): BarPattern[] =>
  Array.from({ length: times }, () => bars).flat()

const BASIC_FULL = layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'], hats: true })
const PUSH_FULL = layer({ pattern: PUSH_BEAT, voices: ['kick', 'snare'], hats: true })

// Crash on the downbeat; the hat drops out there, as a drummer's right hand moves to the cymbal
const CRASH_ON_ONE: readonly number[] = [0]
const withCrash = (bar: BarPattern): BarPattern => ({
  ...bar,
  crash: CRASH_ON_ONE,
  ...(bar['hihat-closed'] ? { 'hihat-closed': bar['hihat-closed'].filter((b) => b !== 0) } : {}),
})

// Curriculum: isolate each voice, combine, then introduce hats and crash one layer at a time
const STEPS: readonly StepSpec[] = [
  { id: 'fg-1a', group: '1 · Basic Beat', title: '1a Kick', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick'] })] },
  { id: 'fg-1b', group: '1 · Basic Beat', title: '1b Snare', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['snare'] })] },
  { id: 'fg-1c', group: '1 · Basic Beat', title: '1c Kick + Snare', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'] })] },
  { id: 'fg-2a', group: '2 · Push Beat', title: '2a Kick', intensity: 1, bars: [layer({ pattern: PUSH_BEAT, voices: ['kick'] })] },
  { id: 'fg-2b', group: '2 · Push Beat', title: '2b Snare', intensity: 1, bars: [layer({ pattern: PUSH_BEAT, voices: ['snare'] })] },
  { id: 'fg-2c', group: '2 · Push Beat', title: '2c Kick + Snare', intensity: 1, bars: [layer({ pattern: PUSH_BEAT, voices: ['kick', 'snare'] })] },
  {
    id: 'fg-link',
    group: 'Link',
    title: 'Run 1c+2c',
    intensity: 1,
    bars: [layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'] }), layer({ pattern: PUSH_BEAT, voices: ['kick', 'snare'] })],
  },
  { id: 'fg-3a', group: '3 · Hi-Hat', title: '3a Hat 8ths', intensity: 2, bars: [layer({ pattern: BASIC_BEAT, voices: [], hats: true })] },
  { id: 'fg-3b', group: '3 · Hi-Hat', title: '3b Hat + Kick', intensity: 2, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick'], hats: true })] },
  { id: 'fg-3c', group: '3 · Hi-Hat', title: '3c Hat + Kick + Snare', intensity: 2, bars: [BASIC_FULL] },
  { id: 'fg-4a', group: '4 · Full Groove', title: '4a Two Bars', intensity: 2, bars: [BASIC_FULL, PUSH_FULL] },
  { id: 'fg-4b', group: '4 · Full Groove', title: '4b Four Bars', intensity: 3, bars: repeat([BASIC_FULL, PUSH_FULL], 2) },
  { id: 'fg-4c', group: '4 · Full Groove', title: '4c Eight Bars', intensity: 3, bars: repeat([BASIC_FULL, BASIC_FULL, BASIC_FULL, PUSH_FULL], 2) },
  { id: 'fg-5a', group: '5 · Crash', title: '5a Crash on 1', intensity: 2, bars: [{ crash: CRASH_ON_ONE }, { crash: CRASH_ON_ONE }] },
  { id: 'fg-5b', group: '5 · Crash', title: '5b Crash + Kick', intensity: 2, bars: [withCrash(layer({ pattern: BASIC_BEAT, voices: ['kick'] }))] },
  { id: 'fg-5c', group: '5 · Crash', title: '5c Crash + Kick + Snare', intensity: 2, bars: [withCrash(layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'] }))] },
  { id: 'fg-5d', group: '5 · Crash', title: '5d Full Groove + Crash', intensity: 3, bars: [withCrash(BASIC_FULL), PUSH_FULL] },
  {
    id: 'fg-5e',
    group: '5 · Crash',
    title: '5e Finale',
    intensity: 3,
    bars: repeat([withCrash(BASIC_FULL), BASIC_FULL, BASIC_FULL, PUSH_FULL], 2),
  },
]

// Build sections with a running chord offset so the harmony progresses through the song
function buildSections(): SongSection[] {
  let chordStart = 0
  return STEPS.map((spec, index) => {
    const section = buildStep({ spec, index, chordStart })
    chordStart += section.chords.length
    return section
  })
}

// Layered Traversal curriculum: each step adds at most one new voice or more bars
export const FIRST_GROOVE_SONG: SongChart = {
  id: 'first-groove',
  title: 'First Groove (Layered Lessons)',
  description: 'Learn kick, snare, hi-hat, and crash one at a time before combining them into longer grooves',
  mode: 'traversal',
  defaultBpm: 80,
  beatsPerMeasure: 4,
  sections: buildSections(),
}
