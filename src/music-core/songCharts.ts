import type { DrumVoice } from './events'
import { buildChordCycle } from './chordCycle'
import type { ExpectedDrumNote, HarmonyChord } from './fixtures'
import {
  LEVEL_1_KICK_SNARE_SONG,
  LEVEL_2_HIHAT_GROOVE_SONG,
  LEVEL_3_CRASH_DYNAMICS_SONG,
} from './traversalLevels'

export type SongSectionKind = 'groove' | 'call-response'

export type InstrumentPerformanceClass = 'drums' | 'monophonic' | 'polyphonic'

export type PhaseGameplayMode =
  | 'platformer'
  | 'call-response'
  | 'sheet-music'
  | 'beat-em-up'
  | 'missile-defense'

export type CrescendoIntensity = 0 | 1 | 2 | 3

export interface BossIdentity {
  readonly id: 'boots' | 'claus'
  readonly name: string
  readonly subtitle: string
}

export interface ExpectedPitchedNote {
  readonly id: string
  readonly beat: number
  readonly durationBeats: number
  readonly midiNote: number
  readonly velocity?: number
  readonly part?: string
  readonly role?: 'player' | 'boss'
}

export interface SectionInstrumentStream {
  readonly instrumentId: string
  readonly instrumentName: string
  readonly performanceClass: InstrumentPerformanceClass
  readonly role: 'player' | 'ambient'
  readonly modeRole?: string
  readonly drums?: readonly ExpectedDrumNote[]
  readonly pitched?: readonly ExpectedPitchedNote[]
}

export interface SongSection {
  readonly id: string
  readonly index: number
  readonly title: string
  // Optional curriculum group label (e.g. '1 · Basic Beat') for grouping sub-steps in the HUD
  readonly group?: string
  readonly boss?: BossIdentity
  readonly kind: SongSectionKind
  readonly mode?: PhaseGameplayMode
  readonly measures: number
  readonly phraseMeasures: number
  readonly totalBeats: number
  readonly passThreshold: number
  readonly intensity: CrescendoIntensity
  readonly expectedDrums: readonly ExpectedDrumNote[]
  readonly chords: readonly HarmonyChord[]
  // Lossless per-instrument compiled note streams for multi-instrument and ambient projections
  readonly instrumentStreams?: readonly SectionInstrumentStream[]
}

export interface SongChart {
  readonly id: string
  readonly version?: string
  readonly title: string
  readonly description: string
  readonly mode: 'traversal' | 'boss'
  readonly defaultBpm: number
  readonly beatsPerMeasure: number
  // Smallest rhythmic subdivision in beats (e.g. 0.5 = 8th notes); drives per-voice hit shadow
  readonly minBeatSpacing?: number
  readonly sections: readonly SongSection[]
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
  LEVEL_1_KICK_SNARE_SONG,
  LEVEL_2_HIHAT_GROOVE_SONG,
  LEVEL_3_CRASH_DYNAMICS_SONG,
  HORIZON_BLOOM_SONG,
  STEADY_SPARK_SONG,
]
