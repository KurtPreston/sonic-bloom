import { describe, expect, it, vi } from 'vitest'
import type { AudioClock, DrumVoice, PerformanceEvent } from '../../music-core'
import { createSkylineHopSong, extractDashSong } from '../../song'
import { DashSession, midiNoteToLabel } from './dashEngine'

function createFakeClock(): { clock: AudioClock; setTime: (sec: number) => void } {
  let nowSec = 0
  const clock: AudioClock = {
    now: () => ({
      audioTimeSec: nowSec,
      realTimeMs: nowSec * 1000,
      baseLatencySec: 0,
      outputLatencySec: 0,
      calibrationOffsetMs: 0,
    }),
    realTimeToAudioTime: (ms: number) => ms / 1000,
    getCalibrationOffsetMs: () => 0,
    setCalibrationOffsetMs: () => {},
    getState: () => 'running',
  }
  return {
    clock,
    setTime: (sec: number) => {
      nowSec = sec
    },
  }
}

function makeMelodyEvent(midiNote: number, audioTimeSec: number): PerformanceEvent {
  return {
    id: 1,
    kind: 'note-on',
    instrument: 'piano',
    midiNote,
    velocity: 0.85,
    audioTimeSec,
    realTimeMs: audioTimeSec * 1000,
    receivedAtMs: audioTimeSec * 1000,
    source: 'keyboard',
  }
}

function makeDrumEvent(voice: DrumVoice, audioTimeSec: number): PerformanceEvent {
  return {
    id: 2,
    kind: 'note-on',
    instrument: 'drums',
    voice,
    velocity: 0.9,
    audioTimeSec,
    realTimeMs: audioTimeSec * 1000,
    receivedAtMs: audioTimeSec * 1000,
    source: 'keyboard',
  }
}

describe('DashSession simulation', () => {
  const skyline = extractDashSong(createSkylineHopSong())!

  it('spawns springboards at (runnerX, noteY) for exact, too-high, and too-low melody notes', () => {
    const { clock, setTime } = createFakeClock()
    const session = new DashSession({ clock, song: skyline })
    session.setRoles({ drums: 'ai', melody: 'human' })
    session.start()

    const beatSec = 60 / session.getSnapshot().bpm
    const beat0Sec = 0.05 + 4 * beatSec

    // Outline 0 is C4 (60) at beat 0 -> exact hit
    const first = session.getOutlines()[0]
    expect(first.label).toBe('C4')
    setTime(beat0Sec)
    session.handlePerformanceEvent(makeMelodyEvent(first.midiNote, beat0Sec))
    expect(session.getOutlines()[0].status).toBe('hit')
    expect(session.getSpringboards()[0].status).toBe('matched')
    expect(session.getSnapshot().stats.melodyHits).toBe(1)

    // Outline 1 is D4 (62) at beat 2 -> play too high (G4 = 67) -> crashes into high block
    const second = session.getOutlines()[1]
    const beat2Sec = beat0Sec + second.beat * beatSec
    setTime(beat2Sec)
    session.handlePerformanceEvent(makeMelodyEvent(67, beat2Sec))
    expect(session.getOutlines()[1].status).toBe('flubbed')
    expect(session.getSpringboards()[1].status).toBe('too-high')
    expect(session.getSpringboards()[1].y).toBeGreaterThan(second.y)
    expect(session.getSnapshot().lastFlub).toBe('crash-block')

    // Outline 2 is E4 (64) at beat 4 -> play too low (C4 = 60) -> below platform, fails to jump
    const third = session.getOutlines()[2]
    const beat4Sec = beat0Sec + third.beat * beatSec
    setTime(beat4Sec)
    session.handlePerformanceEvent(makeMelodyEvent(60, beat4Sec))
    expect(session.getOutlines()[2].status).toBe('flubbed')
    expect(session.getSpringboards()[2].status).toBe('too-low')
    expect(session.getSpringboards()[2].y).toBeLessThan(third.y)
    expect(session.getSnapshot().lastFlub).toBe('missed-jump')
  })

  it('clears drum encounters on matching kick/snare/hat inputs', () => {
    const { clock, setTime } = createFakeClock()
    const session = new DashSession({ clock, song: skyline })
    session.setRoles({ drums: 'human', melody: 'ai' })
    session.start()

    const beatSec = 60 / session.getSnapshot().bpm
    const beat0Sec = 0.05 + 4 * beatSec

    // Beat 0 has a kick (wall), beat 2 has a snare (nasty)
    setTime(beat0Sec)
    session.handlePerformanceEvent(makeDrumEvent('kick', beat0Sec))
    expect(session.getEncounters()[0].status).toBe('cleared')
    expect(session.actionProgress('kick')).not.toBeNull()

    setTime(beat0Sec + 2 * beatSec)
    session.handlePerformanceEvent(makeDrumEvent('snare', beat0Sec + 2 * beatSec))
    expect(session.getEncounters()[1].status).toBe('cleared')
    expect(session.actionProgress('smash')).not.toBeNull()
    expect(session.getSnapshot().stats.drumHits).toBe(2)
  })

  it('auto-plays unstaffed AI roles and invokes audio callbacks on beat', () => {
    const { clock, setTime } = createFakeClock()
    const onAiDrumHit = vi.fn()
    const onAiMelodyNote = vi.fn()
    const session = new DashSession({
      clock,
      song: skyline,
      callbacks: { onAiDrumHit, onAiMelodyNote },
    })
    session.setRoles({ drums: 'ai', melody: 'ai' })
    session.start()

    const beatSec = 60 / session.getSnapshot().bpm
    const beat0Sec = 0.05 + 4 * beatSec

    setTime(beat0Sec + 0.05)
    session.step(0.016)
    expect(onAiMelodyNote).toHaveBeenCalledTimes(1)
    expect(onAiDrumHit).toHaveBeenCalledTimes(1)
    expect(session.getOutlines()[0].status).toBe('hit')
    expect(session.getEncounters()[0].status).toBe('cleared')
  })

  it('restarts the current phrase immediately on any flub in hardcore difficulty', () => {
    const { clock, setTime } = createFakeClock()
    const onPhraseRestart = vi.fn()
    const session = new DashSession({
      clock,
      song: skyline,
      callbacks: { onPhraseRestart },
    })
    session.setRoles({ drums: 'ai', melody: 'human' })
    session.setDifficulty('hardcore')
    session.start()

    const beatSec = 60 / session.getSnapshot().bpm
    const beat0Sec = 0.05 + 4 * beatSec

    // Play wrong pitch (too high) on beat 0
    setTime(beat0Sec)
    session.handlePerformanceEvent(makeMelodyEvent(72, beat0Sec))

    expect(onPhraseRestart).toHaveBeenCalledWith('crash-block')
    expect(session.getSnapshot().localBeat).toBeLessThan(0)
    expect(session.getSnapshot().stats.attempts).toBe(2)
  })

  it('formats MIDI note labels cleanly', () => {
    expect(midiNoteToLabel(60)).toBe('C4')
    expect(midiNoteToLabel(61)).toBe('C#4')
    expect(midiNoteToLabel(72)).toBe('C5')
  })
})
