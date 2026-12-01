import type { DrumVoice } from './events'

export interface ExpectedDrumNote {
  readonly id: string
  readonly beat: number
  readonly voice: DrumVoice
  readonly role?: 'player' | 'boss'
  readonly accent?: boolean
}

export interface HarmonyChord {
  readonly id: string
  readonly beat: number
  readonly durationBeats: number
  readonly symbol: string
  readonly midiNotes: readonly number[]
  readonly color: string
}

export interface MusicalFixture {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly defaultBpm: number
  readonly beatsPerMeasure: number
  readonly totalBeats: number
  readonly expectedDrums: readonly ExpectedDrumNote[]
  readonly chords: readonly HarmonyChord[]
}

// Shared Am - F - C - G chord progression across 4 measures (16 beats)
export const AM_F_C_G_CHORDS: readonly HarmonyChord[] = [
  {
    id: 'ch-am',
    beat: 0,
    durationBeats: 4,
    symbol: 'Am',
    midiNotes: [45, 57, 60, 64],
    color: '#6366f1',
  },
  {
    id: 'ch-f',
    beat: 4,
    durationBeats: 4,
    symbol: 'F',
    midiNotes: [41, 53, 57, 60],
    color: '#38bdf8',
  },
  {
    id: 'ch-c',
    beat: 8,
    durationBeats: 4,
    symbol: 'C',
    midiNotes: [48, 60, 64, 67],
    color: '#34d399',
  },
  {
    id: 'ch-g',
    beat: 12,
    durationBeats: 4,
    symbol: 'G',
    midiNotes: [43, 55, 59, 62],
    color: '#f59e0b',
  },
]

function buildRockGroove(eighthHiHat: boolean): ExpectedDrumNote[] {
  const notes: ExpectedDrumNote[] = []
  let idx = 1

  for (let measure = 0; measure < 4; measure += 1) {
    const base = measure * 4

    // Kick on beats 1 and 3
    notes.push({ id: `n-${idx++}`, beat: base + 0, voice: 'kick', role: 'player', accent: true })
    notes.push({ id: `n-${idx++}`, beat: base + 2, voice: 'kick', role: 'player' })

    // Snare on beats 2 and 4
    notes.push({ id: `n-${idx++}`, beat: base + 1, voice: 'snare', role: 'player', accent: true })
    notes.push({ id: `n-${idx++}`, beat: base + 3, voice: 'snare', role: 'player', accent: true })

    // Quarter-note or eighth-note closed hi-hat pulse
    const step = eighthHiHat ? 0.5 : 1
    for (let offset = 0; offset < 4; offset += step) {
      notes.push({
        id: `n-${idx++}`,
        beat: base + offset,
        voice: 'hihat-closed',
        role: 'player',
      })
    }
  }

  return notes.sort((a, b) => a.beat - b.beat)
}

function buildBossEchoSuite(): ExpectedDrumNote[] {
  // Four 2-measure call-and-response rounds (16 beats * 2 = 32 beats):
  // odd measure = Boss telegraph, even measure = Player echo
  const patterns: readonly (readonly { offset: number; voice: DrumVoice }[])[] = [
    // Round 1: foundational quarter-note kick / snare
    [
      { offset: 0, voice: 'kick' },
      { offset: 1, voice: 'snare' },
      { offset: 2, voice: 'kick' },
      { offset: 3, voice: 'snare' },
    ],
    // Round 2: double-kick rock groove
    [
      { offset: 0, voice: 'kick' },
      { offset: 1, voice: 'snare' },
      { offset: 2, voice: 'kick' },
      { offset: 2.5, voice: 'kick' },
      { offset: 3, voice: 'snare' },
    ],
    // Round 3: hi-hat + kick/snare coordination
    [
      { offset: 0, voice: 'kick' },
      { offset: 0, voice: 'hihat-closed' },
      { offset: 1, voice: 'snare' },
      { offset: 1.5, voice: 'hihat-closed' },
      { offset: 2, voice: 'kick' },
      { offset: 3, voice: 'snare' },
    ],
    // Round 4: energetic tom + snare fill into crash
    [
      { offset: 0, voice: 'kick' },
      { offset: 1, voice: 'snare' },
      { offset: 2, voice: 'tom-high' },
      { offset: 2.5, voice: 'tom-mid' },
      { offset: 3, voice: 'tom-low' },
      { offset: 3.5, voice: 'snare' },
    ],
  ]

  const notes: ExpectedDrumNote[] = []
  let idx = 1

  patterns.forEach((pattern, roundIndex) => {
    const bossStart = roundIndex * 8
    const playerStart = bossStart + 4

    for (const hit of pattern) {
      notes.push({
        id: `boss-${idx++}`,
        beat: bossStart + hit.offset,
        voice: hit.voice,
        role: 'boss',
      })
      notes.push({
        id: `echo-${idx++}`,
        beat: playerStart + hit.offset,
        voice: hit.voice,
        role: 'player',
      })
    }
  })

  return notes.sort((a, b) => a.beat - b.beat)
}

function buildBossChords(): HarmonyChord[] {
  // Repeat Am - F - C - G across 8 measures (2 measures per chord)
  return AM_F_C_G_CHORDS.map((chord, index) => ({
    ...chord,
    id: `boss-${chord.id}`,
    beat: index * 8,
    durationBeats: 8,
  }))
}

export const TRAVERSAL_FIXTURES: readonly MusicalFixture[] = [
  {
    id: 'rock-groove-eighth',
    title: 'Rock Groove (8th Hi-Hat)',
    description: '4-bar Am–F–C–G loop · Kick 1/3, Snare 2/4, 8th Hi-Hats',
    defaultBpm: 84,
    beatsPerMeasure: 4,
    totalBeats: 16,
    expectedDrums: buildRockGroove(true),
    chords: AM_F_C_G_CHORDS,
  },
  {
    id: 'rock-groove-quarter',
    title: 'Starter Groove (Quarter Pulse)',
    description: '4-bar Am–F–C–G loop · Kick 1/3, Snare 2/4, Quarter Hi-Hats',
    defaultBpm: 76,
    beatsPerMeasure: 4,
    totalBeats: 16,
    expectedDrums: buildRockGroove(false),
    chords: AM_F_C_G_CHORDS,
  },
]

export const BOSS_ECHO_FIXTURE: MusicalFixture = {
  id: 'boss-echo-suite',
  title: 'Echo Sentinel (4-Round Call & Response)',
  description: 'Boss plays a 1-bar rhythm; echo it on the next bar to counterattack',
  defaultBpm: 82,
  beatsPerMeasure: 4,
  totalBeats: 32,
  expectedDrums: buildBossEchoSuite(),
  chords: buildBossChords(),
}
