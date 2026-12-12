import { afterEach, describe, expect, it } from 'vitest'
import {
  BUILTIN_STUDIO_PACK_ID,
  getLevelById,
  importMusicXml,
  listDashLevels,
  listLevelPacks,
  listLevels,
  loadLevelProject,
  registerLevelPack,
  synthesizeLeftHandFromChords,
  unregisterLevelPack,
  type LevelPack,
} from './index'

const GRAND_STAFF_XML = `<?xml version="1.0"?>
<score-partwise><part-list/><part id="P1">
<measure number="1">
<attributes><divisions>2</divisions><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><sound tempo="72"/></direction>
<note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
<note><pitch><step>E</step><alter>-1</alter><octave>5</octave></pitch><duration>4</duration><staff>1</staff></note>
<backup><duration>6</duration></backup>
<note><pitch><step>C</step><octave>3</octave></pitch><duration>6</duration><staff>2</staff></note>
<note><chord/><pitch><step>G</step><octave>3</octave></pitch><duration>6</duration><staff>2</staff></note>
</measure></part></score-partwise>`

const LEAD_SHEET_XML = `<score-partwise><part id="P1">
<measure number="1"><attributes><divisions>1</divisions></attributes>
<harmony><root><root-step>D</root-step></root><kind>minor-seventh</kind></harmony>
<note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration></note></measure>
<measure number="2">
<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root><kind>major</kind></harmony>
<note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration></note></measure>
</part></score-partwise>`

const extraPack: LevelPack = {
  id: 'private-pack',
  title: 'Private',
  levels: [
    {
      id: 'private-1',
      title: 'Private One',
      tags: [],
      difficulty: 'hard',
      load: async () => importMusicXml(LEAD_SHEET_XML, { id: 'private-1' }),
    },
  ],
}

describe('level registry', () => {
  afterEach(() => {
    unregisterLevelPack('private-pack')
  })

  it('ships a built-in pack with loadable levels', async () => {
    expect(listLevelPacks().map((pack) => pack.id)).toContain('builtin')
    const level = getLevelById('builtin-two-hand-warmup')
    expect(level?.packId).toBe('builtin')
    const project = await loadLevelProject(level!)
    expect(project.clips.length).toBe(2)
  })

  it('registers, lists, and unregisters external packs', async () => {
    registerLevelPack(extraPack)
    expect(listLevels('private-pack').map((level) => level.id)).toEqual(['private-1'])
    const level = getLevelById('private-1')
    expect(level?.packId).toBe('private-pack')
    expect((await loadLevelProject(level!)).id).toBe('private-1')
    expect(unregisterLevelPack('private-pack')).toBe(true)
    expect(getLevelById('private-1')).toBeUndefined()
    expect(unregisterLevelPack('builtin')).toBe(false)
  })

  it('rejects levels without a project or loader', () => {
    expect(() =>
      registerLevelPack({
        id: 'bad',
        title: 'Bad',
        levels: [{ id: 'x', title: 'X', tags: [], difficulty: 'easy' }],
      }),
    ).toThrow()
  })

  it('exposes built-in Studio/Dash songs and external Dash-eligible packs via listDashLevels', () => {
    expect(listLevelPacks().map((pack) => pack.id)).toContain(BUILTIN_STUDIO_PACK_ID)
    const builtInDash = listDashLevels()
    expect(builtInDash.map((song) => song.project.id)).toContain('dash-skyline-hop')

    const templateProject = builtInDash[0].project
    const customProject = {
      ...templateProject,
      id: 'external-dash-pack-song',
      title: 'External Dash Song',
    }
    registerLevelPack({
      id: 'private-pack',
      title: 'External Dash Pack',
      levels: [
        {
          id: customProject.id,
          title: customProject.title,
          tags: ['dash'],
          difficulty: 'medium',
          project: customProject,
        },
      ],
    })
    expect(listDashLevels().map((song) => song.project.id)).toContain('external-dash-pack-song')
  })
})

describe('MusicXML importer', () => {
  it('splits grand-staff notes into hands with time and tempo', () => {
    const project = importMusicXml(GRAND_STAFF_XML, { id: 'gs' })
    expect(project.bpm).toBe(72)
    expect(project.beatsPerMeasure).toBe(3)
    expect(project.instruments[0].performanceClass).toBe('polyphonic')
    const notes = project.clips.flatMap((clip) => (clip.kind === 'piano-roll' ? clip.notes : []))
    const right = notes.filter((note) => note.part === 'right')
    const left = notes.filter((note) => note.part === 'left')
    expect(right.map((note) => [note.midiNote, note.beat, note.durationBeats])).toEqual([
      [72, 0, 1],
      [75, 1, 2],
    ])
    expect(left.map((note) => [note.midiNote, note.beat])).toEqual([
      [48, 0],
      [55, 0],
    ])
  })

  it('extracts harmony chords and synthesizes a left hand for lead sheets', () => {
    const project = importMusicXml(LEAD_SHEET_XML)
    expect(project.bpm).toBe(100)
    expect(project.chordLane.map((chord) => [chord.symbol, chord.startMeasure])).toEqual([
      ['Dm7', 0],
      ['Bb', 1],
    ])
    const left = project.clips.find((clip) => clip.id === 'clip-left')
    expect(left?.kind === 'piano-roll' && left.notes.every((note) => note.part === 'left')).toBe(
      true,
    )
    expect(importMusicXml(LEAD_SHEET_XML, { synthesizeLeftHand: false }).clips).toHaveLength(1)
  })

  it('builds bass-plus-shell voicings from a chord lane', () => {
    const { chordLane, beatsPerMeasure } = importMusicXml(LEAD_SHEET_XML)
    const notes = synthesizeLeftHandFromChords({ chordLane, beatsPerMeasure })
    const first = notes.filter((note) => note.beat === 0)
    expect(first).toHaveLength(1)
    expect(first[0].midiNote).toBeLessThan(48)
    const stab = notes.filter((note) => note.beat === 1)
    expect(stab.length).toBeGreaterThanOrEqual(3)
    expect(stab.every((note) => note.midiNote >= 48 && note.midiNote <= 59)).toBe(true)
  })
})
