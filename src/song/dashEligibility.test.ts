import { describe, expect, it } from 'vitest'
import { extractDashSong, filterDashEligibleSongs, isMonophonicEventStream } from './dashEligibility'
import { createBlankUserSong, REPO_STUDIO_SONGS } from './library'
import { createSkylineHopSong } from './presets'
import type { SongProject } from './types'

describe('Dash song eligibility', () => {
  it('recognizes all built-in repo songs with drums and monophonic lead tracks as eligible', () => {
    const eligible = filterDashEligibleSongs(REPO_STUDIO_SONGS)
    const ids = eligible.map((song) => song.project.id)

    expect(ids).toContain('dash-skyline-hop')
    expect(ids).toContain('dash-rooftop-sprint')
    expect(ids).toContain('studio-horizon-sketch')

    const skyline = eligible.find((song) => song.project.id === 'dash-skyline-hop')
    expect(skyline?.drumInstrument.id).toBe('inst-drums')
    expect(skyline?.melodyInstrument.id).toBe('inst-melody')
    expect(skyline?.sections.length).toBe(2)
    expect(skyline?.drumEvents.length).toBeGreaterThan(0)
    expect(skyline?.melodyEvents.length).toBeGreaterThan(0)
  })

  it('rejects a song that has drums but no melody notes', () => {
    const blank = createBlankUserSong(1)
    expect(extractDashSong(blank)).toBeNull()
  })

  it('rejects a song whose only synth track contains simultaneous chords', () => {
    const base = createSkylineHopSong()
    const chordOnly: SongProject = {
      ...base,
      id: 'poly-only',
      instruments: base.instruments.filter((inst) => inst.id !== 'inst-bass'),
      clips: [
        ...base.clips,
        {
          id: 'chord-clip',
          name: 'Chords',
          kind: 'piano-roll',
          lengthMeasures: 2,
          color: '#38bdf8',
          notes: [
            { id: 'c1', beat: 0, durationBeats: 1, midiNote: 60, velocity: 0.8 },
            { id: 'c2', beat: 0, durationBeats: 1, midiNote: 64, velocity: 0.8 },
          ],
        },
      ],
      tracks: [
        base.tracks[0],
        {
          instrumentId: 'inst-melody',
          sequencerClips: [
            { id: 'pl-ch', clipId: 'chord-clip', startMeasure: 0, lengthMeasures: 2 },
          ],
          controllerClips: [],
        },
      ],
    }

    expect(extractDashSong(chordOnly)).toBeNull()
  })

  it('detects monophonic vs polyphonic compiled synth streams accurately', () => {
    expect(
      isMonophonicEventStream([
        { id: 'a', instrumentId: 'm', beat: 0, durationBeats: 1, midiNote: 60, velocity: 0.8 },
        { id: 'b', instrumentId: 'm', beat: 1, durationBeats: 1, midiNote: 64, velocity: 0.8 },
      ]),
    ).toBe(true)

    expect(
      isMonophonicEventStream([
        { id: 'a', instrumentId: 'm', beat: 0, durationBeats: 1, midiNote: 60, velocity: 0.8 },
        { id: 'b', instrumentId: 'm', beat: 0, durationBeats: 1, midiNote: 67, velocity: 0.8 },
      ]),
    ).toBe(false)
  })
})
