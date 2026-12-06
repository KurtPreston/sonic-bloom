import { BOOTS_THE_CAT, type DrumVoice } from '../music-core'
import { DEFAULT_AV_SYNTH_PRESETS, type AvSynthPatch } from '../synth'
import { createChordBlock } from './chords'
import type {
  ArpeggiatorClip,
  ControllerClip,
  DrumGridClip,
  DrumGridNote,
  SongClip,
  SongProject,
} from './types'

const STUDIO_SONG_STORAGE_KEY = 'sonic-bloom:studio-song:v1'

// Helper to build a DrumGridNote list from a compact voice -> beat offsets map
function makeDrumNotes(
  prefix: string,
  pattern: Partial<Record<DrumVoice, readonly number[]>>,
): DrumGridNote[] {
  const notes: DrumGridNote[] = []
  let idx = 1
  for (const [voice, beats] of Object.entries(pattern) as [
    DrumVoice,
    readonly number[],
  ][]) {
    for (const beat of beats) {
      notes.push({
        id: `${prefix}-d-${idx++}`,
        beat,
        voice,
        velocity: beat % 1 === 0 ? 0.9 : 0.72,
        accent: beat === 0 || voice === 'snare',
      })
    }
  }
  return notes.sort((a, b) => a.beat - b.beat)
}

// Curated Drum Grid clip presets ready to drop onto drum lanes
export const PRESET_DRUM_CLIPS: readonly DrumGridClip[] = [
  {
    id: 'preset-drum-basic-rock',
    name: 'Basic Rock',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#ff5a3c',
    notes: makeDrumNotes('basic-rock', {
      kick: [0, 2],
      snare: [1, 3],
    }),
  },
  {
    id: 'preset-drum-four-floor',
    name: 'Four on Floor',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#fb923c',
    notes: makeDrumNotes('four-floor', {
      kick: [0, 1, 2, 3],
      snare: [1, 3],
      'hihat-closed': [0.5, 1.5, 2.5, 3.5],
    }),
  },
  {
    id: 'preset-drum-8th-groove',
    name: '8th-Hat Groove',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#f59e0b',
    notes: makeDrumNotes('8th-groove', {
      kick: [0, 2],
      snare: [1, 3],
      'hihat-closed': [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    }),
  },
  {
    id: 'preset-drum-double-kick',
    name: 'Double-Kick Push',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#f43f5e',
    notes: makeDrumNotes('double-kick', {
      kick: [0, 2, 2.5],
      snare: [1, 3],
      'hihat-closed': [0, 1, 2, 3],
    }),
  },
  {
    id: 'preset-drum-boots-cats',
    name: 'Boots & Cats',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#ec4899',
    notes: makeDrumNotes('boots-cats', {
      kick: [0, 2],
      'hihat-closed': [0.5, 1.5, 2.5, 3.5],
    }),
  },
  {
    id: 'preset-drum-turnaround',
    name: 'Turnaround Fill',
    kind: 'drum-grid',
    lengthMeasures: 1,
    color: '#a855f7',
    notes: makeDrumNotes('turnaround', {
      crash: [0],
      kick: [0, 2, 2.5],
      snare: [1, 3, 3.5],
      'hihat-closed': [0.5, 1, 1.5, 2, 2.5],
    }),
  },
]

// Curated Arpeggiator (chord-relative) clip presets for bass, harmony, and lead lanes
export const PRESET_ARPEGGIATOR_CLIPS: readonly ArpeggiatorClip[] = [
  {
    id: 'preset-arp-bass-root-fifth',
    name: 'Bass: Root-Fifth',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#6366f1',
    notes: [
      { id: 'brf-1', beat: 0, durationBeats: 1.5, degree: 0, octaveOffset: -1, velocity: 0.88 },
      { id: 'brf-2', beat: 2, durationBeats: 1.5, degree: 2, octaveOffset: -1, velocity: 0.8 },
    ],
  },
  {
    id: 'preset-arp-bass-8th-drive',
    name: 'Bass: 8th Drive',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#4f46e5',
    notes: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((beat, idx) => ({
      id: `b8d-${idx + 1}`,
      beat,
      durationBeats: 0.42,
      degree: idx === 6 || idx === 7 ? 2 : 0,
      octaveOffset: -1,
      velocity: idx % 2 === 0 ? 0.86 : 0.68,
    })),
  },
  {
    id: 'preset-arp-bass-octave',
    name: 'Bass: Octave Bounce',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#818cf8',
    notes: [
      { id: 'bob-1', beat: 0, durationBeats: 0.45, degree: 0, octaveOffset: -1, velocity: 0.9 },
      { id: 'bob-2', beat: 0.5, durationBeats: 0.45, degree: 0, octaveOffset: 0, velocity: 0.72 },
      { id: 'bob-3', beat: 1, durationBeats: 0.45, degree: 0, octaveOffset: -1, velocity: 0.85 },
      { id: 'bob-4', beat: 1.5, durationBeats: 0.45, degree: 0, octaveOffset: 0, velocity: 0.72 },
      { id: 'bob-5', beat: 2, durationBeats: 0.45, degree: 2, octaveOffset: -1, velocity: 0.86 },
      { id: 'bob-6', beat: 2.5, durationBeats: 0.45, degree: 0, octaveOffset: 0, velocity: 0.74 },
      { id: 'bob-7', beat: 3, durationBeats: 0.45, degree: 1, octaveOffset: -1, velocity: 0.82 },
      { id: 'bob-8', beat: 3.5, durationBeats: 0.45, degree: 2, octaveOffset: -1, velocity: 0.76 },
    ],
  },
  {
    id: 'preset-arp-harm-quarter-stab',
    name: 'Harmony: Quarter Stabs',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#38bdf8',
    notes: [0, 1, 2, 3].flatMap((beat, barIdx) => [
      { id: `hqs-${barIdx}-0`, beat, durationBeats: 0.7, degree: 0, octaveOffset: 0, velocity: 0.62 },
      { id: `hqs-${barIdx}-1`, beat, durationBeats: 0.7, degree: 1, octaveOffset: 0, velocity: 0.58 },
      { id: `hqs-${barIdx}-2`, beat, durationBeats: 0.7, degree: 2, octaveOffset: 0, velocity: 0.58 },
    ]),
  },
  {
    id: 'preset-arp-harm-broken-triad',
    name: 'Harmony: Broken Triad',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#22d3ee',
    notes: [
      { id: 'hbt-1', beat: 0, durationBeats: 0.9, degree: 0, octaveOffset: 0, velocity: 0.74 },
      { id: 'hbt-2', beat: 1, durationBeats: 0.9, degree: 1, octaveOffset: 0, velocity: 0.7 },
      { id: 'hbt-3', beat: 2, durationBeats: 0.9, degree: 2, octaveOffset: 0, velocity: 0.72 },
      { id: 'hbt-4', beat: 3, durationBeats: 0.9, degree: 1, octaveOffset: 0, velocity: 0.68 },
    ],
  },
  {
    id: 'preset-arp-harm-shimmer-8th',
    name: 'Harmony: Shimmer 8ths',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#34d399',
    notes: [0, 1, 2, 3, 2, 1, 2, 3].map((degree, idx) => ({
      id: `hs8-${idx + 1}`,
      beat: idx * 0.5,
      durationBeats: 0.45,
      degree,
      octaveOffset: 0,
      velocity: idx % 2 === 0 ? 0.72 : 0.58,
    })),
  },
  {
    id: 'preset-arp-lead-rising',
    name: 'Lead: Rising Climb',
    kind: 'arpeggiator',
    lengthMeasures: 2,
    color: '#10b981',
    notes: [
      { id: 'lrc-1', beat: 0, durationBeats: 0.9, degree: 0, octaveOffset: 1, velocity: 0.8 },
      { id: 'lrc-2', beat: 1, durationBeats: 0.9, degree: 1, octaveOffset: 1, velocity: 0.78 },
      { id: 'lrc-3', beat: 2, durationBeats: 1.5, degree: 2, octaveOffset: 1, velocity: 0.84 },
      { id: 'lrc-4', beat: 4, durationBeats: 0.9, degree: 2, octaveOffset: 1, velocity: 0.82 },
      { id: 'lrc-5', beat: 5, durationBeats: 0.9, degree: 3, octaveOffset: 1, velocity: 0.86 },
      { id: 'lrc-6', beat: 6, durationBeats: 1.8, degree: 2, octaveOffset: 1, velocity: 0.8 },
    ],
  },
  {
    id: 'preset-arp-lead-syncopated',
    name: 'Lead: Syncopated Spark',
    kind: 'arpeggiator',
    lengthMeasures: 1,
    color: '#a3e635',
    notes: [
      { id: 'lsp-1', beat: 0, durationBeats: 0.65, degree: 2, octaveOffset: 1, velocity: 0.82 },
      { id: 'lsp-2', beat: 0.75, durationBeats: 0.65, degree: 1, octaveOffset: 1, velocity: 0.76 },
      { id: 'lsp-3', beat: 1.5, durationBeats: 0.9, degree: 0, octaveOffset: 1, velocity: 0.84 },
      { id: 'lsp-4', beat: 2.5, durationBeats: 0.65, degree: 2, octaveOffset: 1, velocity: 0.78 },
      { id: 'lsp-5', beat: 3.25, durationBeats: 0.65, degree: 3, octaveOffset: 1, velocity: 0.86 },
    ],
  },
]

// Curated Controller clip presets for real-time synth filter, LFO, and visual modulation
export const PRESET_CONTROLLER_CLIPS: readonly ControllerClip[] = [
  {
    id: 'preset-ctrl-filter-open',
    name: 'Filter Open (4b)',
    kind: 'controller',
    lengthMeasures: 1,
    color: '#facc15',
    rampBeats: 4,
    override: {
      filter: { cutoffHz: 6400, resonance: 5.5 },
    },
  },
  {
    id: 'preset-ctrl-filter-close',
    name: 'Filter Close (2b)',
    kind: 'controller',
    lengthMeasures: 1,
    color: '#64748b',
    rampBeats: 2,
    override: {
      filter: { cutoffHz: 950, resonance: 2.0 },
    },
  },
  {
    id: 'preset-ctrl-lfo-wobble',
    name: 'LFO Wobble On',
    kind: 'controller',
    lengthMeasures: 1,
    color: '#c084fc',
    rampBeats: 2,
    override: {
      lfo: { enabled: true, depth: 0.68, syncDivision: '1/8', audioTarget: 'filter' },
    },
  },
  {
    id: 'preset-ctrl-lfo-off',
    name: 'LFO Off',
    kind: 'controller',
    lengthMeasures: 1,
    color: '#475569',
    rampBeats: 0,
    override: {
      lfo: { enabled: false, depth: 0 },
    },
  },
  {
    id: 'preset-ctrl-visual-pillars',
    name: 'Visual: Pillars',
    kind: 'controller',
    lengthMeasures: 1,
    color: '#f472b6',
    rampBeats: 0,
    override: {
      visual: { renderMode: 'pillars', hueBase: 325 },
    },
  },
]

export const ALL_PRESET_CLIPS: readonly SongClip[] = [
  ...PRESET_DRUM_CLIPS,
  ...PRESET_ARPEGGIATOR_CLIPS,
  ...PRESET_CONTROLLER_CLIPS,
]

function findSynthPreset(id: string): AvSynthPatch {
  return (
    DEFAULT_AV_SYNTH_PRESETS.find((preset) => preset.id === id) ??
    DEFAULT_AV_SYNTH_PRESETS[0]
  )
}

// Build a fresh, ready-to-play 4-phase starter SongProject using the preset clips
export function createStarterStudioSong(): SongProject {
  return {
    id: 'studio-horizon-sketch',
    title: 'Horizon Sketch',
    description: 'Four-phase studio arrangement with player drums, chord-driven arps, and a filter sweep',
    bpm: 92,
    key: { tonic: 'A', mode: 'minor' },
    beatsPerMeasure: 4,
    totalMeasures: 14,
    instruments: [
      {
        id: 'inst-drums',
        name: 'Player Kit',
        kind: 'drums',
        role: 'player',
        muted: false,
        solo: false,
        color: '#ff5a3c',
      },
      {
        id: 'inst-bass',
        name: 'Horizon Bass',
        kind: 'synth',
        role: 'backing',
        muted: false,
        solo: false,
        color: '#6366f1',
        patch: findSynthPreset('saw-horizon-bass'),
      },
      {
        id: 'inst-harmony',
        name: 'Crystal Arp',
        kind: 'synth',
        role: 'backing',
        muted: false,
        solo: false,
        color: '#22d3ee',
        patch: findSynthPreset('crystal-triangle-arp'),
      },
      {
        id: 'inst-lead',
        name: 'Pulse Lead',
        kind: 'synth',
        role: 'backing',
        muted: false,
        solo: false,
        color: '#34d399',
        patch: findSynthPreset('square-pulse-lead'),
      },
    ],
    clips: ALL_PRESET_CLIPS,
    phaseLane: [
      {
        id: 'phase-1',
        startMeasure: 0,
        lengthMeasures: 4,
        title: 'Warmup Pulse',
        group: '1 · Intro',
        kind: 'platformer',
        intensity: 1,
        passThreshold: 0.7,
      },
      {
        id: 'phase-2',
        startMeasure: 4,
        lengthMeasures: 4,
        title: 'Rising Groove',
        group: '2 · Groove',
        kind: 'platformer',
        intensity: 2,
        passThreshold: 0.7,
      },
      {
        id: 'phase-3',
        startMeasure: 8,
        lengthMeasures: 2,
        title: 'Boots Echo',
        group: '3 · Boss',
        kind: 'call-response',
        intensity: 2,
        passThreshold: 0.7,
        boss: BOOTS_THE_CAT,
      },
      {
        id: 'phase-4',
        startMeasure: 10,
        lengthMeasures: 4,
        title: 'Horizon Climax',
        group: '4 · Climax',
        kind: 'platformer',
        intensity: 3,
        passThreshold: 0.7,
      },
    ],
    chordLane: [
      createChordBlock({ id: 'ch-1', symbol: 'Am', startMeasure: 0, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-2', symbol: 'F', startMeasure: 2, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-3', symbol: 'C', startMeasure: 4, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-4', symbol: 'G', startMeasure: 6, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-5', symbol: 'Dm', startMeasure: 8, lengthMeasures: 1 }),
      createChordBlock({ id: 'ch-6', symbol: 'F', startMeasure: 9, lengthMeasures: 1 }),
      createChordBlock({ id: 'ch-7', symbol: 'Am', startMeasure: 10, lengthMeasures: 1 }),
      createChordBlock({ id: 'ch-8', symbol: 'F', startMeasure: 11, lengthMeasures: 1 }),
      createChordBlock({ id: 'ch-9', symbol: 'C', startMeasure: 12, lengthMeasures: 1 }),
      createChordBlock({ id: 'ch-10', symbol: 'G', startMeasure: 13, lengthMeasures: 1 }),
    ],
    tracks: [
      {
        instrumentId: 'inst-drums',
        sequencerClips: [
          { id: 'pl-d-1', clipId: 'preset-drum-basic-rock', startMeasure: 0, lengthMeasures: 4 },
          { id: 'pl-d-2', clipId: 'preset-drum-8th-groove', startMeasure: 4, lengthMeasures: 4 },
          { id: 'pl-d-3', clipId: 'preset-drum-boots-cats', startMeasure: 8, lengthMeasures: 2 },
          { id: 'pl-d-4', clipId: 'preset-drum-double-kick', startMeasure: 10, lengthMeasures: 3 },
          { id: 'pl-d-5', clipId: 'preset-drum-turnaround', startMeasure: 13, lengthMeasures: 1 },
        ],
        controllerClips: [],
      },
      {
        instrumentId: 'inst-bass',
        sequencerClips: [
          { id: 'pl-b-1', clipId: 'preset-arp-bass-root-fifth', startMeasure: 0, lengthMeasures: 4 },
          { id: 'pl-b-2', clipId: 'preset-arp-bass-8th-drive', startMeasure: 4, lengthMeasures: 6 },
          { id: 'pl-b-3', clipId: 'preset-arp-bass-octave', startMeasure: 10, lengthMeasures: 4 },
        ],
        controllerClips: [
          { id: 'pl-bc-1', clipId: 'preset-ctrl-filter-open', startMeasure: 10, lengthMeasures: 1 },
        ],
      },
      {
        instrumentId: 'inst-harmony',
        sequencerClips: [
          { id: 'pl-h-1', clipId: 'preset-arp-harm-broken-triad', startMeasure: 0, lengthMeasures: 4 },
          { id: 'pl-h-2', clipId: 'preset-arp-harm-shimmer-8th', startMeasure: 4, lengthMeasures: 10 },
        ],
        controllerClips: [
          { id: 'pl-hc-1', clipId: 'preset-ctrl-lfo-wobble', startMeasure: 8, lengthMeasures: 1 },
          { id: 'pl-hc-2', clipId: 'preset-ctrl-lfo-off', startMeasure: 10, lengthMeasures: 1 },
        ],
      },
      {
        instrumentId: 'inst-lead',
        sequencerClips: [
          { id: 'pl-l-1', clipId: 'preset-arp-lead-rising', startMeasure: 4, lengthMeasures: 4 },
          { id: 'pl-l-2', clipId: 'preset-arp-lead-syncopated', startMeasure: 10, lengthMeasures: 4 },
        ],
        controllerClips: [],
      },
    ],
  }
}

// Load persisted Studio SongProject from localStorage, falling back to the starter song
export function loadSavedStudioSong(): SongProject {
  if (typeof window === 'undefined') {
    return createStarterStudioSong()
  }
  try {
    const raw = window.localStorage.getItem(STUDIO_SONG_STORAGE_KEY)
    if (!raw) {
      return createStarterStudioSong()
    }
    const parsed = JSON.parse(raw) as Partial<SongProject>
    if (
      !parsed ||
      typeof parsed.id !== 'string' ||
      !Array.isArray(parsed.instruments) ||
      !Array.isArray(parsed.clips) ||
      !Array.isArray(parsed.tracks)
    ) {
      return createStarterStudioSong()
    }
    return parsed as SongProject
  } catch {
    return createStarterStudioSong()
  }
}

// Persist the active Studio SongProject to localStorage
export function saveStudioSong(project: SongProject): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(STUDIO_SONG_STORAGE_KEY, JSON.stringify(project))
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
