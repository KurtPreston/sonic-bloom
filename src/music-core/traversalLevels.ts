import { buildChordCycle } from './chordCycle'
import type { DrumVoice } from './events'
import type { ExpectedDrumNote } from './fixtures'
import type { BossIdentity, CrescendoIntensity, SongChart, SongSection } from './songCharts'

// One bar of a drum pattern: beat offsets (0-based quarter notes) per voice
type BarPattern = Partial<Record<DrumVoice, readonly number[]>>

const BASIC_BEAT: BarPattern = {
  kick: [0, 2],
  snare: [1, 3],
}

const PUSH_BEAT: BarPattern = {
  kick: [0, 1.5, 2],
  snare: [1, 3, 3.5],
}

const DOUBLE_KICK_BEAT: BarPattern = {
  kick: [0, 2, 2.5],
  snare: [1, 3],
}

const SYNCOPATED_BEAT: BarPattern = {
  kick: [0, 1.5, 2.5],
  snare: [1, 3],
}

const TURNAROUND_BEAT: BarPattern = {
  kick: [0, 2, 2.5],
  snare: [1, 3, 3.5],
}

const HAT_QUARTERS: readonly number[] = [0, 1, 2, 3]
const HAT_UPBEATS: readonly number[] = [0.5, 1.5, 2.5, 3.5]
const HAT_EIGHTHS: readonly number[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]
const CRASH_ON_ONE: readonly number[] = [0]

// Keep only the listed voices from a bar pattern, optionally layering quarter or 8th hats
function layer({
  pattern,
  voices,
  hats = 'none',
}: {
  pattern: BarPattern
  voices: readonly DrumVoice[]
  hats?: 'none' | 'quarters' | 'eighths'
}): BarPattern {
  const bar: BarPattern = {}
  for (const voice of voices) {
    bar[voice] = pattern[voice] ?? []
  }
  if (hats === 'quarters') {
    bar['hihat-closed'] = HAT_QUARTERS
  } else if (hats === 'eighths') {
    bar['hihat-closed'] = HAT_EIGHTHS
  }
  return bar
}

// Crash on beat 1 replaces the hat hit on beat 1, matching a drummer's right hand moving to the cymbal
function withCrash(bar: BarPattern): BarPattern {
  return {
    ...bar,
    crash: CRASH_ON_ONE,
    ...(bar['hihat-closed']
      ? { 'hihat-closed': bar['hihat-closed'].filter((b) => b !== 0) }
      : {}),
  }
}

// Expand a list of bars into chronologically sorted player notes with stable IDs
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

  notes.sort((a, b) => a.beat - b.beat)
  return notes.map((n, i) => ({ ...n, id: `${prefix}-n-${i + 1}` }))
}

interface StepSpec {
  readonly id: string
  readonly group: string
  readonly title: string
  readonly intensity: CrescendoIntensity
  readonly bars: readonly BarPattern[]
  readonly boss?: BossIdentity
}

// Convert curriculum step specs (groove or boss call-and-response) into sections with chord motion
function buildLevelSections(steps: readonly StepSpec[]): SongSection[] {
  let chordStart = 0
  return steps.map((spec, index) => {
    const phraseMeasures = spec.bars.length
    const isBossCallResponse = Boolean(spec.boss)
    const measures = isBossCallResponse ? phraseMeasures * 2 : phraseMeasures
    const chords = buildChordCycle({
      prefix: spec.id,
      measures,
      measuresPerChord: Math.max(1, Math.min(2, phraseMeasures)),
      startChord: chordStart,
    })
    chordStart += chords.length

    // Boss sections mirror every call bar as a player echo exactly phraseMeasures bars later
    const expectedDrums = isBossCallResponse
      ? buildCallResponseNotes({ prefix: spec.id, bars: spec.bars })
      : buildNotes({ prefix: spec.id, bars: spec.bars })

    return {
      id: spec.id,
      index,
      title: spec.title,
      group: spec.group,
      boss: spec.boss,
      kind: isBossCallResponse ? 'call-response' : 'groove',
      measures,
      phraseMeasures,
      totalBeats: measures * 4,
      passThreshold: 0.7,
      intensity: spec.intensity,
      expectedDrums,
      chords,
    }
  })
}

// Expand call bars into paired boss call notes and player echo notes shifted by one phrase
function buildCallResponseNotes({
  prefix,
  bars,
}: {
  prefix: string
  bars: readonly BarPattern[]
}): ExpectedDrumNote[] {
  const phraseBeats = bars.length * 4
  const callNotes = buildNotes({ prefix: `${prefix}-call`, bars })
  const paired: ExpectedDrumNote[] = []
  let idx = 1

  for (const note of callNotes) {
    paired.push({
      id: `${prefix}-boss-${idx}`,
      beat: note.beat,
      voice: note.voice,
      role: 'boss',
      accent: note.accent,
    })
    paired.push({
      id: `${prefix}-echo-${idx}`,
      beat: phraseBeats + note.beat,
      voice: note.voice,
      role: 'player',
      accent: note.accent,
    })
    idx += 1
  }

  return paired.sort((a, b) => a.beat - b.beat)
}

const repeat = (bars: readonly BarPattern[], times: number): BarPattern[] =>
  Array.from({ length: times }, () => bars).flat()

// Boots the Cat: Level 1's boots-and-cats boss on a wheeled drum rig
export const BOOTS_THE_CAT: BossIdentity = {
  id: 'boots',
  name: 'Boots the Cat',
  subtitle: 'Boots & Cats Boss',
}

// Claus the House Mouse: Level 2's house-music boss on a wheeled drum rig
export const CLAUS_THE_MOUSE: BossIdentity = {
  id: 'claus',
  name: 'Claus the House Mouse',
  subtitle: 'House Groove Boss',
}

const BOOTS_KICK_HAT: BarPattern = {
  kick: [0, 2],
  'hihat-closed': HAT_UPBEATS,
}

const BOOTS_SNARE_HAT: BarPattern = {
  snare: [1, 3],
  'hihat-closed': HAT_UPBEATS,
}

const BOOTS_AND_CATS: BarPattern = {
  kick: [0, 2],
  snare: [1, 3],
  'hihat-closed': HAT_UPBEATS,
}

const BOOTS_KICK_PICKUP: BarPattern = {
  kick: [0, 2, 2.5],
  snare: [1, 3],
  'hihat-closed': [0.5, 1.5, 3.5],
}

const BOOTS_SNARE_DROP: BarPattern = {
  kick: [0, 2],
  snare: [1],
  'hihat-closed': HAT_UPBEATS,
}

const BOOTS_SNARE_FILL: BarPattern = {
  kick: [0, 2],
  snare: [1, 3, 3.5],
  'hihat-closed': [0.5, 1.5, 2.5],
}

// Level 1: Kick and snare foundation, Storm Clouds hi-hat tease, then Boss Boots the Cat
const LEVEL_1_STEPS: readonly StepSpec[] = [
  { id: 'l1-1a', group: '1 · Basic Beat', title: '1a Kick', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick'] })] },
  { id: 'l1-1b', group: '1 · Basic Beat', title: '1b Snare', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['snare'] })] },
  { id: 'l1-1c', group: '1 · Basic Beat', title: '1c Kick + Snare', intensity: 0, bars: [BASIC_BEAT] },
  { id: 'l1-2a', group: '2 · Push Beat', title: '2a Push Kick', intensity: 1, bars: [layer({ pattern: PUSH_BEAT, voices: ['kick'] })] },
  { id: 'l1-2b', group: '2 · Push Beat', title: '2b Push Snare', intensity: 1, bars: [layer({ pattern: PUSH_BEAT, voices: ['snare'] })] },
  { id: 'l1-2c', group: '2 · Push Beat', title: '2c Push Groove', intensity: 1, bars: [PUSH_BEAT] },
  { id: 'l1-3a', group: '3 · Double Kick', title: '3a Double Kick', intensity: 2, bars: [DOUBLE_KICK_BEAT] },
  { id: 'l1-3b', group: '3 · Double Kick', title: '3b Two-Bar Mix', intensity: 2, bars: [BASIC_BEAT, DOUBLE_KICK_BEAT] },
  { id: 'l1-4a', group: '4 · Syncopated', title: '4a Syncopation', intensity: 2, bars: [SYNCOPATED_BEAT] },
  { id: 'l1-4b', group: '4 · Syncopated', title: '4b Four-Bar Run', intensity: 3, bars: [BASIC_BEAT, PUSH_BEAT, BASIC_BEAT, DOUBLE_KICK_BEAT] },
  { id: 'l1-4c', group: '4 · Syncopated', title: '4c Finale', intensity: 3, bars: [BASIC_BEAT, PUSH_BEAT, SYNCOPATED_BEAT, TURNAROUND_BEAT] },
  // Foreshadowing: rain clouds drift in before meeting their source, Boots the Cat
  { id: 'l1-5a', group: '5 · Storm Clouds', title: '5a Rain Clouds', intensity: 2, bars: [{ 'hihat-closed': HAT_QUARTERS }] },
  { id: 'l1-5b', group: '5 · Storm Clouds', title: '5b Upbeat Clouds', intensity: 2, bars: [{ 'hihat-closed': HAT_UPBEATS }] },
  { id: 'l1-5c', group: '5 · Storm Clouds', title: '5c Storm Pulse', intensity: 2, bars: [{ kick: [0, 2], 'hihat-closed': HAT_UPBEATS }] },
  // Boss: Boots the Cat — builds from upbeat hats into classic "boots and cats" with light climax syncopation
  { id: 'boots-hat', group: '6 · Boss: Boots', title: 'B1 Storm Source', intensity: 2, boss: BOOTS_THE_CAT, bars: [{ 'hihat-closed': HAT_UPBEATS }] },
  { id: 'boots-1a', group: '6 · Boss: Boots', title: 'B2 Boots & Hats', intensity: 2, boss: BOOTS_THE_CAT, bars: [BOOTS_KICK_HAT] },
  { id: 'boots-1b', group: '6 · Boss: Boots', title: 'B3 Cats & Hats', intensity: 2, boss: BOOTS_THE_CAT, bars: [BOOTS_SNARE_HAT] },
  { id: 'boots-1c', group: '6 · Boss: Boots', title: 'B4 Boots & Cats', intensity: 2, boss: BOOTS_THE_CAT, bars: [BOOTS_AND_CATS] },
  { id: 'boots-2a', group: '6 · Boss: Boots', title: 'B5 Double Boots', intensity: 2, boss: BOOTS_THE_CAT, bars: [BOOTS_AND_CATS, BOOTS_AND_CATS] },
  { id: 'boots-2b', group: '6 · Boss: Boots', title: 'B6 Kick Pickup', intensity: 3, boss: BOOTS_THE_CAT, bars: [BOOTS_AND_CATS, BOOTS_KICK_PICKUP] },
  { id: 'boots-2c', group: '6 · Boss: Boots', title: 'B7 Snare Drop', intensity: 3, boss: BOOTS_THE_CAT, bars: [BOOTS_AND_CATS, BOOTS_SNARE_DROP] },
  { id: 'boots-4a', group: '6 · Boss: Boots', title: 'B8 Boots Climax', intensity: 3, boss: BOOTS_THE_CAT, bars: [BOOTS_AND_CATS, BOOTS_KICK_PICKUP, BOOTS_SNARE_DROP, BOOTS_SNARE_FILL] },
]

export const LEVEL_1_KICK_SNARE_SONG: SongChart = {
  id: 'level-1-kick-snare',
  version: '1.6.0',
  title: 'Level 1 · Kick & Snare (Boss: Boots)',
  description: 'Master kick and snare patterns, brave the storm clouds, and face Boots the Cat',
  mode: 'traversal',
  defaultBpm: 78,
  beatsPerMeasure: 4,
  minBeatSpacing: 0.5,
  sections: buildLevelSections(LEVEL_1_STEPS),
}

// Level 2: Introduces hi-hat (quarter pulse first, then 8th notes) over kick & snare, then Boss Claus the House Mouse
const BASIC_QUARTER_HAT = layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'], hats: 'quarters' })
const BASIC_EIGHTH_HAT = layer({ pattern: BASIC_BEAT, voices: ['kick', 'snare'], hats: 'eighths' })
const PUSH_EIGHTH_HAT = layer({ pattern: PUSH_BEAT, voices: ['kick', 'snare'], hats: 'eighths' })
const DOUBLE_KICK_EIGHTH_HAT = layer({ pattern: DOUBLE_KICK_BEAT, voices: ['kick', 'snare'], hats: 'eighths' })
const TURNAROUND_EIGHTH_HAT = layer({ pattern: TURNAROUND_BEAT, voices: ['kick', 'snare'], hats: 'eighths' })

const LEVEL_2_STEPS: readonly StepSpec[] = [
  { id: 'l2-1a', group: '1 · Quarter Hat', title: '1a Hat Pulse', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: [], hats: 'quarters' })] },
  { id: 'l2-1b', group: '1 · Quarter Hat', title: '1b Hat + Kick', intensity: 0, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick'], hats: 'quarters' })] },
  { id: 'l2-1c', group: '1 · Quarter Hat', title: '1c Quarter Groove', intensity: 1, bars: [BASIC_QUARTER_HAT] },
  { id: 'l2-2a', group: '2 · Eighth Hat', title: '2a Hat 8ths', intensity: 1, bars: [layer({ pattern: BASIC_BEAT, voices: [], hats: 'eighths' })] },
  { id: 'l2-2b', group: '2 · Eighth Hat', title: '2b 8ths + Kick', intensity: 2, bars: [layer({ pattern: BASIC_BEAT, voices: ['kick'], hats: 'eighths' })] },
  { id: 'l2-2c', group: '2 · Eighth Hat', title: '2c Basic Rock', intensity: 2, bars: [BASIC_EIGHTH_HAT] },
  { id: 'l2-3a', group: '3 · Full Groove', title: '3a Two Bars', intensity: 2, bars: [BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT] },
  { id: 'l2-3b', group: '3 · Full Groove', title: '3b Four Bars', intensity: 3, bars: repeat([BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT], 2) },
  { id: 'l2-3c', group: '3 · Full Groove', title: '3c Eight Bars', intensity: 3, bars: repeat([BASIC_EIGHTH_HAT, BASIC_EIGHTH_HAT, BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT], 2) },
  // Boss: Claus the House Mouse — escalating 1 -> 2 -> 4 bar eighth-note hi-hat call-and-response finale
  { id: 'claus-1a', group: '4 · Boss: Claus', title: 'B1 House Pulse', intensity: 2, boss: CLAUS_THE_MOUSE, bars: [BASIC_EIGHTH_HAT] },
  { id: 'claus-1b', group: '4 · Boss: Claus', title: 'B2 Push Groove', intensity: 2, boss: CLAUS_THE_MOUSE, bars: [PUSH_EIGHTH_HAT] },
  { id: 'claus-2a', group: '4 · Boss: Claus', title: 'B3 Double Kick', intensity: 2, boss: CLAUS_THE_MOUSE, bars: [BASIC_EIGHTH_HAT, DOUBLE_KICK_EIGHTH_HAT] },
  { id: 'claus-2b', group: '4 · Boss: Claus', title: 'B4 House Push', intensity: 3, boss: CLAUS_THE_MOUSE, bars: [BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT] },
  { id: 'claus-4a', group: '4 · Boss: Claus', title: 'B5 Claus Climax', intensity: 3, boss: CLAUS_THE_MOUSE, bars: [BASIC_EIGHTH_HAT, DOUBLE_KICK_EIGHTH_HAT, PUSH_EIGHTH_HAT, TURNAROUND_EIGHTH_HAT] },
]

export const LEVEL_2_HIHAT_GROOVE_SONG: SongChart = {
  id: 'level-2-hihat',
  version: '1.2.0',
  title: 'Level 2 · Hi-Hat Groove (Boss: Claus)',
  description: 'Layer quarter-note and eighth-note hi-hats over kick and snare, then face Claus the House Mouse',
  mode: 'traversal',
  defaultBpm: 80,
  beatsPerMeasure: 4,
  minBeatSpacing: 0.5,
  sections: buildLevelSections(LEVEL_2_STEPS),
}

// Level 3: Adds crash accents on downbeats and turnarounds over the full rock groove
const LEVEL_3_STEPS: readonly StepSpec[] = [
  { id: 'l3-1a', group: '1 · Crash Accent', title: '1a Crash on 1', intensity: 1, bars: [{ crash: CRASH_ON_ONE }, { crash: CRASH_ON_ONE }] },
  { id: 'l3-1b', group: '1 · Crash Accent', title: '1b Crash + Kick', intensity: 1, bars: [withCrash(layer({ pattern: BASIC_BEAT, voices: ['kick'] }))] },
  { id: 'l3-1c', group: '1 · Crash Accent', title: '1c Crash + Backbeat', intensity: 2, bars: [withCrash(BASIC_BEAT)] },
  { id: 'l3-2a', group: '2 · Full Kit', title: '2a Crash Entry', intensity: 2, bars: [withCrash(BASIC_EIGHTH_HAT), PUSH_EIGHTH_HAT] },
  { id: 'l3-2b', group: '2 · Full Kit', title: '2b Four-Bar Phrase', intensity: 3, bars: [withCrash(BASIC_EIGHTH_HAT), BASIC_EIGHTH_HAT, BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT] },
  { id: 'l3-2c', group: '2 · Full Kit', title: '2c Finale', intensity: 3, bars: repeat([withCrash(BASIC_EIGHTH_HAT), BASIC_EIGHTH_HAT, BASIC_EIGHTH_HAT, PUSH_EIGHTH_HAT], 2) },
]

export const LEVEL_3_CRASH_DYNAMICS_SONG: SongChart = {
  id: 'level-3-crash',
  version: '1.1.0',
  title: 'Level 3 · Crash & Dynamics',
  description: 'Add crash accents on downbeats and turnarounds over the full groove',
  mode: 'traversal',
  defaultBpm: 82,
  beatsPerMeasure: 4,
  minBeatSpacing: 0.5,
  sections: buildLevelSections(LEVEL_3_STEPS),
}
