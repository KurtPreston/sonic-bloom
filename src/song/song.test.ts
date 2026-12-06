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
  findChordTemplate,
  getDefaultChordSymbolForKey,
  getDiatonicChordsForKey,
  isRepoSong,
  listStudioSongEntries,
  resolveChordDegreeToMidi,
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

describe('song keys & diatonic chord filtering', () => {
  it('generates accurate diatonic triads and 7ths across major, minor, and modal keys', () => {
    const cMajor = getDiatonicChordsForKey({ tonic: 'C', mode: 'major' })
    const cMajorTriads = cMajor.filter((c) => c.category === 'triad').map((c) => c.template.symbol)
    expect(cMajorTriads).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'])

    const dDorian = getDiatonicChordsForKey({ tonic: 'D', mode: 'dorian' })
    const dDorianTriads = dDorian.filter((c) => c.category === 'triad').map((c) => c.template.symbol)
    expect(dDorianTriads).toEqual(['Dm', 'Em', 'F', 'G', 'Am', 'Bdim', 'C'])

    const dMajor = getDiatonicChordsForKey({ tonic: 'D', mode: 'major' })
    const dMajorTriads = dMajor.filter((c) => c.category === 'triad').map((c) => c.template.symbol)
    expect(dMajorTriads).toEqual(['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim'])

    const aHarmonicMinor = getDiatonicChordsForKey({ tonic: 'A', mode: 'harmonic-minor' })
    const aHarmTriads = aHarmonicMinor
      .filter((c) => c.category === 'triad')
      .map((c) => c.template.symbol)
    expect(aHarmTriads).toEqual(['Am', 'Bdim', 'Caug', 'Dm', 'E', 'F', 'G#dim'])
  })

  it('resolves generated chord symbols via findChordTemplate and defaults new chords to tonic', () => {
    const fSharpMin7 = findChordTemplate('F#m7')
    expect(fSharpMin7.symbol).toBe('F#m7')
    expect(fSharpMin7.rootMidi).toBe(54) // F#3
    expect(fSharpMin7.intervals).toEqual([0, 3, 7, 10])

    const bbMaj7 = createChordBlock({
      id: 'bb-1',
      symbol: 'Bbmaj7',
      startMeasure: 0,
      lengthMeasures: 2,
    })
    expect(bbMaj7.rootMidi).toBe(58) // Bb3
    expect(bbMaj7.intervals).toEqual([0, 4, 7, 11])

    expect(getDefaultChordSymbolForKey()).toBe('Am')
    expect(getDefaultChordSymbolForKey({ tonic: 'F#', mode: 'major' })).toBe('F#')
    expect(getDefaultChordSymbolForKey({ tonic: 'B', mode: 'locrian' })).toBe('Bdim')
  })
})
