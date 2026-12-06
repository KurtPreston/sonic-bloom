import { describe, expect, it } from 'vitest'
import { DEFAULT_AV_SYNTH_PRESETS } from '../synth'
import {
  REPO_STUDIO_SONGS,
  compileSongProject,
  compileSongToChart,
  createBlankUserSong,
  createChordBlock,
  createStarterStudioSong,
  deleteUserSong,
  duplicateSongAsUserCopy,
  evaluatePatchAtBeat,
  isRepoSong,
  listStudioSongEntries,
  resolveChordDegreeToMidi,
  resolveInstrumentPerformanceClass,
  saveUserSong,
  type CompiledControllerEvent,
  type SongProject,
} from './index'

describe('song chords & arpeggiator resolution', () => {
  it('resolves chord degrees and wraps octaves cleanly', () => {
    const am = createChordBlock({
      id: 'am',
      symbol: 'Am',
      startMeasure: 0,
      lengthMeasures: 1,
    })
    expect(resolveChordDegreeToMidi({ chord: am, degree: 0 })).toBe(57) // A3
    expect(resolveChordDegreeToMidi({ chord: am, degree: 1 })).toBe(60) // C4
    expect(resolveChordDegreeToMidi({ chord: am, degree: 2 })).toBe(64) // E4
    expect(resolveChordDegreeToMidi({ chord: am, degree: 3 })).toBe(69) // A4 (wrapped)
    expect(
      resolveChordDegreeToMidi({ chord: am, degree: 0, octaveOffset: -1 }),
    ).toBe(45) // A2
  })

  it('resolves arpeggiator notes dynamically against changing chords on the Chord lane', () => {
    const project: SongProject = {
      id: 'arp-test',
      title: 'Arp Test',
      description: '',
      bpm: 100,
      beatsPerMeasure: 4,
      totalMeasures: 2,
      instruments: [
        {
          id: 'synth-1',
          name: 'Lead',
          kind: 'synth',
          role: 'backing',
          muted: false,
          solo: false,
          color: '#38bdf8',
          patch: DEFAULT_AV_SYNTH_PRESETS[0],
        },
      ],
      clips: [
        {
          id: 'arp-1',
          name: 'Root Pulse',
          kind: 'arpeggiator',
          lengthMeasures: 1,
          color: '#38bdf8',
          notes: [
            {
              id: 'n1',
              beat: 0,
              durationBeats: 1,
              degree: 0,
              octaveOffset: 0,
              velocity: 0.8,
            },
          ],
        },
      ],
      phaseLane: [],
      chordLane: [
        createChordBlock({ id: 'c1', symbol: 'Am', startMeasure: 0, lengthMeasures: 1 }),
        createChordBlock({ id: 'c2', symbol: 'F', startMeasure: 1, lengthMeasures: 1 }),
      ],
      tracks: [
        {
          instrumentId: 'synth-1',
          sequencerClips: [
            { id: 'pl-1', clipId: 'arp-1', startMeasure: 0, lengthMeasures: 2 },
          ],
          controllerClips: [],
        },
      ],
    }

    const compiled = compileSongProject(project)
    expect(compiled.synthEvents).toHaveLength(2)
    expect(compiled.synthEvents[0].beat).toBe(0)
    expect(compiled.synthEvents[0].midiNote).toBe(57) // Am root
    expect(compiled.synthEvents[1].beat).toBe(4)
    expect(compiled.synthEvents[1].midiNote).toBe(53) // F root
  })
})

describe('controller lane patch overrides & ramps', () => {
  it('interpolates numeric parameters smoothly over rampBeats and applies instant overrides', () => {
    const base = {
      ...DEFAULT_AV_SYNTH_PRESETS[0],
      filter: { ...DEFAULT_AV_SYNTH_PRESETS[0].filter, cutoffHz: 1000 },
      lfo: { ...DEFAULT_AV_SYNTH_PRESETS[0].lfo, enabled: false, depth: 0 },
    }
    const events: CompiledControllerEvent[] = [
      {
        id: 'e1',
        instrumentId: 'synth-1',
        beat: 4,
        rampBeats: 4,
        override: { filter: { cutoffHz: 5000 } },
      },
      {
        id: 'e2',
        instrumentId: 'synth-1',
        beat: 12,
        rampBeats: 0,
        override: { lfo: { enabled: true, depth: 0.6 } },
      },
    ]

    expect(evaluatePatchAtBeat({ basePatch: base, events, beat: 2 }).filter.cutoffHz).toBe(
      1000,
    )
    expect(evaluatePatchAtBeat({ basePatch: base, events, beat: 6 }).filter.cutoffHz).toBe(
      3000,
    )
    expect(evaluatePatchAtBeat({ basePatch: base, events, beat: 8 }).filter.cutoffHz).toBe(
      5000,
    )
    const afterInstant = evaluatePatchAtBeat({ basePatch: base, events, beat: 12 })
    expect(afterInstant.lfo.enabled).toBe(true)
    expect(afterInstant.lfo.depth).toBeCloseTo(0.6)
  })
})

describe('compileSongToChart', () => {
  it('compiles platformer and auto-doubled call-response phases from the starter song', () => {
    const starter = createStarterStudioSong()
    const chart = compileSongToChart(starter)

    expect(chart.sections).toHaveLength(4)
    expect(chart.sections[0].kind).toBe('groove')
    expect(chart.sections[0].measures).toBe(4)
    expect(chart.sections[0].expectedDrums.length).toBeGreaterThan(0)

    // Phase 3 is a 2-measure call-response phase -> auto-doubled to 4 measures (boss + player)
    const bossSection = chart.sections[2]
    expect(bossSection.kind).toBe('call-response')
    expect(bossSection.phraseMeasures).toBe(2)
    expect(bossSection.measures).toBe(4)
    const bossHits = bossSection.expectedDrums.filter((n) => n.role === 'boss')
    const playerHits = bossSection.expectedDrums.filter((n) => n.role === 'player')
    expect(bossHits.length).toBeGreaterThan(0)
    expect(playerHits.length).toBe(bossHits.length)
    expect(playerHits[0].beat - bossHits[0].beat).toBe(8)

    // Lossless per-instrument streams preserve all instruments alongside expectedDrums
    const streams = chart.sections[0].instrumentStreams
    expect(streams).toHaveLength(starter.instruments.length)
    const drumStream = streams?.find((s) => s.instrumentId === 'inst-drums')
    const bassStream = streams?.find((s) => s.instrumentId === 'inst-bass')
    expect(drumStream?.performanceClass).toBe('drums')
    expect(drumStream?.role).toBe('player')
    expect(bassStream?.performanceClass).toBe('monophonic')
    expect(bassStream?.role).toBe('ambient')
    expect((bassStream?.pitched?.length ?? 0) > 0).toBe(true)
  })

  it('infers performanceClass, preserves note part tags, and applies per-phase casting', () => {
    const project: SongProject = {
      id: 'multi-inst-test',
      title: 'Multi-Instrument Test',
      description: '',
      bpm: 90,
      beatsPerMeasure: 4,
      totalMeasures: 2,
      instruments: [
        {
          id: 'drums',
          name: 'Kit',
          kind: 'drums',
          role: 'player',
          muted: false,
          solo: false,
          color: '#ff5a3c',
        },
        {
          id: 'piano',
          name: 'Grand Piano',
          kind: 'synth',
          performanceClass: 'polyphonic',
          role: 'backing',
          muted: false,
          solo: false,
          color: '#38bdf8',
          patch: DEFAULT_AV_SYNTH_PRESETS[0],
        },
        {
          id: 'lead',
          name: 'Solo Lead',
          kind: 'synth',
          role: 'backing',
          muted: false,
          solo: false,
          color: '#34d399',
          patch: DEFAULT_AV_SYNTH_PRESETS[0],
        },
      ],
      clips: [
        {
          id: 'drum-clip',
          name: 'Beat',
          kind: 'drum-grid',
          lengthMeasures: 1,
          color: '#ff5a3c',
          notes: [{ id: 'd1', beat: 0, voice: 'kick', velocity: 0.9 }],
        },
        {
          id: 'piano-clip',
          name: 'Two Hands',
          kind: 'piano-roll',
          lengthMeasures: 1,
          color: '#38bdf8',
          notes: [
            { id: 'lh1', beat: 0, durationBeats: 2, midiNote: 48, velocity: 0.8, part: 'left' },
            { id: 'rh1', beat: 0, durationBeats: 1, midiNote: 60, velocity: 0.85, part: 'right' },
            { id: 'rh2', beat: 0, durationBeats: 1, midiNote: 64, velocity: 0.85, part: 'right' },
          ],
        },
        {
          id: 'lead-clip',
          name: 'Line',
          kind: 'arpeggiator',
          lengthMeasures: 1,
          color: '#34d399',
          notes: [
            {
              id: 'l1',
              beat: 1,
              durationBeats: 1,
              degree: 0,
              octaveOffset: 0,
              velocity: 0.8,
              part: 'melody',
            },
          ],
        },
      ],
      phaseLane: [
        {
          id: 'phase-piano-solo',
          startMeasure: 0,
          lengthMeasures: 1,
          title: 'Piano Solo',
          kind: 'platformer',
          intensity: 1,
          passThreshold: 0.75,
          casting: {
            mode: 'sheet-music',
            members: [
              { instrumentId: 'piano', role: 'player', modeRole: 'grand-staff' },
              { instrumentId: 'drums', role: 'ambient' },
            ],
          },
        },
        {
          id: 'phase-default-drums',
          startMeasure: 1,
          lengthMeasures: 1,
          title: 'Default Drums',
          kind: 'platformer',
          intensity: 2,
          passThreshold: 0.7,
        },
      ],
      chordLane: [
        createChordBlock({ id: 'c1', symbol: 'C', startMeasure: 0, lengthMeasures: 2 }),
      ],
      tracks: [
        {
          instrumentId: 'drums',
          sequencerClips: [{ id: 'p-d', clipId: 'drum-clip', startMeasure: 0, lengthMeasures: 2 }],
          controllerClips: [],
        },
        {
          instrumentId: 'piano',
          sequencerClips: [{ id: 'p-p', clipId: 'piano-clip', startMeasure: 0, lengthMeasures: 2 }],
          controllerClips: [],
        },
        {
          instrumentId: 'lead',
          sequencerClips: [{ id: 'p-l', clipId: 'lead-clip', startMeasure: 0, lengthMeasures: 2 }],
          controllerClips: [],
        },
      ],
    }

    const compiled = compileSongProject(project)
    expect(compiled.synthEvents.find((e) => e.midiNote === 48)?.part).toBe('left')
    expect(compiled.synthEvents.find((e) => e.midiNote === 64)?.part).toBe('right')
    expect(compiled.synthEvents.find((e) => e.instrumentId === 'lead')?.part).toBe('melody')

    // Performance class inference respects explicit class, drums kind, and name hints
    expect(
      resolveInstrumentPerformanceClass({
        instrument: project.instruments[2],
        synthEvents: compiled.synthEvents,
      }),
    ).toBe('monophonic')

    const chart = compileSongToChart(project)
    const pianoPhase = chart.sections[0]
    expect(pianoPhase.mode).toBe('sheet-music')
    // Drums are cast as ambient in phase 0, so top-level expectedDrums is empty
    expect(pianoPhase.expectedDrums).toHaveLength(0)

    const pianoStream = pianoPhase.instrumentStreams?.find((s) => s.instrumentId === 'piano')
    expect(pianoStream?.role).toBe('player')
    expect(pianoStream?.modeRole).toBe('grand-staff')
    expect(pianoStream?.performanceClass).toBe('polyphonic')
    expect(pianoStream?.pitched?.map((n) => n.part)).toEqual(['left', 'right', 'right'])

    // Phase 1 omits casting and falls back to default player-drum behavior
    const defaultDrumPhase = chart.sections[1]
    expect(defaultDrumPhase.mode).toBe('platformer')
    expect(defaultDrumPhase.expectedDrums).toHaveLength(1)
    expect(defaultDrumPhase.expectedDrums[0].beat).toBe(0)
    expect(defaultDrumPhase.expectedDrums[0].voice).toBe('kick')
  })
})

describe('studio song library (read-only repo songs & editable user copies)', () => {
  it('marks repo songs as read-only and produces editable deep copies', () => {
    const repoSong = REPO_STUDIO_SONGS[0]
    expect(isRepoSong(repoSong.id)).toBe(true)

    const copy = duplicateSongAsUserCopy(repoSong)
    expect(isRepoSong(copy.id)).toBe(false)
    expect(copy.id).not.toBe(repoSong.id)
    expect(copy.title).toBe(`${repoSong.title} (Copy)`)
    expect(copy.tracks).toEqual(repoSong.tracks)

    // Repo song remains untouched by save/delete helpers
    expect(saveUserSong(repoSong)).toEqual([])
    expect(deleteUserSong(repoSong.id)).toEqual([])
  })

  it('creates a blank user song that compiles to a valid playable SongChart', () => {
    const blank = createBlankUserSong(1)
    expect(isRepoSong(blank.id)).toBe(false)

    const entries = listStudioSongEntries([blank])
    expect(entries[0].readOnly).toBe(true)
    expect(entries[entries.length - 1].readOnly).toBe(false)
    expect(entries[entries.length - 1].project.id).toBe(blank.id)

    const chart = compileSongToChart(blank)
    expect(chart.sections.length).toBeGreaterThan(0)
    expect(chart.sections[0].expectedDrums.length).toBeGreaterThan(0)
  })
})
