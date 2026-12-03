import { describe, expect, it, vi } from 'vitest'
import type { WebAudioBackingEngine } from '../audio'
import type { AudioClock, DrumVoice } from '../music-core'
import { GameSession } from './gameSession'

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

function createSpyBacking() {
  const scheduledBackingVoices: DrumVoice[] = []
  const backing = {
    setChordsEnabled: vi.fn(),
    isChordsEnabled: () => true,
    setClickEnabled: vi.fn(),
    isClickEnabled: () => true,
    scheduleChord: vi.fn(),
    scheduleClick: vi.fn(),
    scheduleBossCue: vi.fn(),
    scheduleBackingDrum: vi.fn(({ voice }: { voice: DrumVoice }) => {
      scheduledBackingVoices.push(voice)
    }),
    playPhraseOutcomeStinger: vi.fn(),
    stopAll: vi.fn(),
  } as unknown as WebAudioBackingEngine
  return { backing, scheduledBackingVoices }
}

describe('GameSession adaptive layer isolation', () => {
  it('schedules soft backing drums for dropped voices after 2 failures on a multi-voice section', () => {
    const { clock, setTime } = createFakeClock()
    const { backing, scheduledBackingVoices } = createSpyBacking()
    const session = new GameSession({ clock, backing })

    // Select Horizon Bloom, whose section 0 is multi-voice (kick + snare)
    session.setMode('traversal')
    session.setTraversalSong('horizon-bloom')
    session.start()

    // Count-in is 4 beats at 84 BPM (~2.857s), plus 0.05s start offset
    const beatSec = 60 / session.getSnapshot().bpm
    const startOffset = 0.05 + 4 * beatSec

    // Step through 2 failed 1-bar attempts (beats 0..4 and 4..8) to trigger Kick-only isolation
    setTime(startOffset + 4.1 * beatSec)
    session.step(0.016)
    expect(session.getSnapshot().progress.isolation).toBeNull()

    setTime(startOffset + 8.1 * beatSec)
    session.step(0.016)
    const snap = session.getSnapshot()
    expect(snap.progress.isolation?.label).toBe('Kick')
    expect(session.outcomeBanner?.outcome.isolationTransition).toBe('entered')

    // Advance across the isolated bar (beats 8..12) and verify dropped snares play as backing
    for (let beat = 8.2; beat <= 11.8; beat += 0.4) {
      setTime(startOffset + beat * beatSec)
      session.step(0.016)
    }
    expect(scheduledBackingVoices).toEqual(['snare', 'snare'])
  })
})
