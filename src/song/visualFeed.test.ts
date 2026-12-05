import { describe, expect, it } from 'vitest'
import { DEFAULT_AV_SYNTH_PRESETS } from '../synth'
import { SongVisualFeed, createStarterStudioSong } from './index'

const patch = DEFAULT_AV_SYNTH_PRESETS[0]

// Build a feed with one layer per synth instrument from the starter song
function createFeed() {
  const project = createStarterStudioSong()
  const feed = new SongVisualFeed()
  feed.setInstruments(project.instruments)
  const synthId = project.instruments.find((inst) => inst.kind === 'synth')!.id
  return { feed, synthId, project }
}

describe('SongVisualFeed', () => {
  it('keeps one layer per synth instrument', () => {
    const { feed, project } = createFeed()
    const synthCount = project.instruments.filter((inst) => inst.kind === 'synth').length
    expect(feed.getLayers()).toHaveLength(synthCount)
  })

  it('fires note visuals at their scheduled audio time and releases them after the duration', () => {
    const { feed, synthId } = createFeed()
    feed.enqueueNote({ instrumentId: synthId, midiNote: 60, velocity: 0.8, startTimeSec: 1, durationSec: 0.5, patch })
    const layer = feed.getLayers().find((item) => item.instrumentId === synthId)!

    // Nothing shows before the note's start time
    feed.step({ audioNowSec: 0.9, dtSec: 0.016 })
    expect(layer.state.notes).toHaveLength(0)

    // Struck and held at its start time
    feed.step({ audioNowSec: 1.0, dtSec: 0.016 })
    expect(layer.state.notes).toHaveLength(1)
    expect(layer.state.notes[0].keyHeld).toBe(true)

    // Released once its duration elapses
    feed.step({ audioNowSec: 1.6, dtSec: 0.016 })
    expect(layer.state.notes[0].keyHeld).toBe(false)
    expect(feed.getPendingCount()).toBe(0)
  })

  it('releases a repeated pitch before re-striking it at the same instant', () => {
    const { feed, synthId } = createFeed()
    feed.enqueueNote({ instrumentId: synthId, midiNote: 64, velocity: 0.8, startTimeSec: 0.5, durationSec: 0.5, patch })
    feed.enqueueNote({ instrumentId: synthId, midiNote: 64, velocity: 0.8, startTimeSec: 1.0, durationSec: 0.5, patch })
    feed.step({ audioNowSec: 1.0, dtSec: 0.016 })
    const notes = feed.getLayers().find((item) => item.instrumentId === synthId)!.state.notes
    expect(notes.filter((note) => note.keyHeld)).toHaveLength(1)
  })

  it('clear() drops pending events and releases held visuals', () => {
    const { feed, synthId } = createFeed()
    feed.enqueueNote({ instrumentId: synthId, midiNote: 60, velocity: 0.8, startTimeSec: 0, durationSec: 4, patch })
    feed.enqueueNote({ instrumentId: synthId, midiNote: 62, velocity: 0.8, startTimeSec: 2, durationSec: 1, patch })
    feed.step({ audioNowSec: 0.1, dtSec: 0.016 })
    feed.clear()
    expect(feed.getPendingCount()).toBe(0)
    const notes = feed.getLayers().find((item) => item.instrumentId === synthId)!.state.notes
    expect(notes.every((note) => !note.keyHeld)).toBe(true)
  })
})
