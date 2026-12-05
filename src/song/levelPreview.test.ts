import { describe, expect, it } from 'vitest'
import type { AudioClock } from '../music-core'
import { LevelPreview, compileSongToPreviewChart, createStarterStudioSong, type SongProject } from './index'

// Starter song with phase 2 removed, leaving a 4-measure gap at measures 4–7
function songWithGap(): SongProject {
  const base = createStarterStudioSong()
  return { ...base, phaseLane: base.phaseLane.filter((phase) => phase.id !== 'phase-2') }
}

function createFakeClock(): { clock: AudioClock; setTime: (sec: number) => void } {
  let nowSec = 0
  const clock: AudioClock = {
    now: () => ({ audioTimeSec: nowSec, realTimeMs: nowSec * 1000, baseLatencySec: 0, outputLatencySec: 0, calibrationOffsetMs: 0 }),
    realTimeToAudioTime: (ms: number) => ms / 1000,
    getCalibrationOffsetMs: () => 0,
    setCalibrationOffsetMs: () => {},
    getState: () => 'running',
  }
  return { clock, setTime: (sec) => { nowSec = sec } }
}

describe('compileSongToPreviewChart', () => {
  it('times sections exactly like the arrangement, filling gaps and playing call-response once', () => {
    const project = songWithGap()
    const chart = compileSongToPreviewChart(project)
    expect(chart.sections.map((s) => s.title)).toEqual(['Warmup Pulse', 'Interlude', expect.any(String), expect.any(String)])
    expect(chart.sections.map((s) => s.measures)).toEqual([4, 4, 2, 4])
    expect(chart.sections.reduce((sum, s) => sum + s.measures, 0)).toBe(project.totalMeasures)

    // Gap carries no notes; call-response keeps only in-place player notes
    expect(chart.sections[1].expectedDrums).toHaveLength(0)
    const callResponse = chart.sections[2]
    expect(callResponse.kind).toBe('groove')
    expect(callResponse.expectedDrums.every((note) => note.role === 'player' && note.beat < 8)).toBe(true)
    expect(chart.sections.every((s) => s.passThreshold === 0)).toBe(true)
  })

  it('slices a region that starts and ends mid-phase', () => {
    const chart = compileSongToPreviewChart(createStarterStudioSong(), { startMeasure: 2, lengthMeasures: 4 })
    expect(chart.sections.map((s) => s.measures)).toEqual([2, 2])
    expect(chart.sections.flatMap((s) => s.expectedDrums).every((note) => note.beat < 8)).toBe(true)
  })
})

describe('LevelPreview', () => {
  it('autoplays every player note in the arrangement without a miss', () => {
    const project = createStarterStudioSong()
    const { clock, setTime } = createFakeClock()
    const preview = new LevelPreview({ clock })
    const secPerBeat = 60 / project.bpm
    const totalBeats = project.totalMeasures * project.beatsPerMeasure

    // Advance the shared clock in ~60fps frames while the arrangement plays from beat 0
    const dt = 1 / 60
    for (let t = 0; t < totalBeats * secPerBeat - 0.05; t += dt) {
      setTime(t)
      preview.sync({ project, playing: true, arrangementBeat: t / secPerBeat, region: null })
      preview.step(dt)
    }
    const stats = preview.session.getStats()
    const expectedNotes = compileSongToPreviewChart(project).sections.reduce((sum, s) => sum + s.expectedDrums.length, 0)
    expect(expectedNotes).toBeGreaterThan(0)
    expect(preview.session.hitNoteKeys.size).toBe(expectedNotes)
    expect(preview.session.missedNoteKeys.size).toBe(0)
    expect(stats.failed).toBe(false)
  })

  it('restarts at the region start when a loop wraps', () => {
    const project = createStarterStudioSong()
    const { clock, setTime } = createFakeClock()
    const preview = new LevelPreview({ clock })
    const region = { startMeasure: 4, lengthMeasures: 2 }
    preview.sync({ project, playing: true, arrangementBeat: 15, region })
    expect(preview.session.getActiveRun().section.measures).toBe(2)

    // Jumping back to the loop start resyncs to raw beat 0 of the region chart
    setTime(10)
    preview.sync({ project, playing: true, arrangementBeat: 16, region })
    expect(preview.session.transport.getRawBeat(10)).toBeCloseTo(0)

    preview.sync({ project, playing: false, arrangementBeat: 16, region })
    expect(preview.isActive()).toBe(false)
  })
})
