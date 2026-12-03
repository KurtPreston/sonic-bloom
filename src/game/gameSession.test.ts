import { describe, expect, it, vi } from 'vitest'
import type { WebAudioBackingEngine } from '../audio'
import type { AudioClock, DrumVoice } from '../music-core'
import { GameSession } from './gameSession'
import { hitTestSpatialKit } from './spatialCues'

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
  const scheduledBossDrumVoices: DrumVoice[] = []
  const backing = {
    setChordsEnabled: vi.fn(),
    isChordsEnabled: () => true,
    setClickEnabled: vi.fn(),
    isClickEnabled: () => true,
    scheduleChord: vi.fn(),
    scheduleClick: vi.fn(),
    scheduleBossCue: vi.fn(),
    scheduleBossDrum: vi.fn(({ voice }: { voice: DrumVoice }) => {
      scheduledBossDrumVoices.push(voice)
    }),
    scheduleBackingDrum: vi.fn(({ voice }: { voice: DrumVoice }) => {
      scheduledBackingVoices.push(voice)
    }),
    playPhraseOutcomeStinger: vi.fn(),
    stopAll: vi.fn(),
  } as unknown as WebAudioBackingEngine
  return { backing, scheduledBackingVoices, scheduledBossDrumVoices }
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

  it('schedules boss drum hits during Traversal boss sections and retries without layer isolation', () => {
    const { clock, setTime } = createFakeClock()
    const { backing, scheduledBossDrumVoices } = createSpyBacking()
    const session = new GameSession({ clock, backing })

    session.setMode('traversal')
    session.setTraversalSong('level-1-kick-snare')
    const clausBootsAndCatsIndex = session
      .getSnapshot()
      .progress.sections.findIndex((s) => s.id === 'claus-1c')
    expect(clausBootsAndCatsIndex).toBeGreaterThan(0)

    session.jumpToSection(clausBootsAndCatsIndex)
    const beatSec = 60 / session.getSnapshot().bpm
    const startOffset = 0.05 + 4 * beatSec

    // Step across the 1-bar call (beats 0..4) and verify Claus plays boots-and-cats (kick-hat-snare-hat)
    for (let beat = 0.1; beat <= 3.9; beat += 0.25) {
      setTime(startOffset + beat * beatSec)
      session.step(0.016)
    }
    expect(scheduledBossDrumVoices).toEqual([
      'kick',
      'hihat-closed',
      'snare',
      'hihat-closed',
      'kick',
      'hihat-closed',
      'snare',
      'hihat-closed',
    ])

    // Let two 2-bar boss attempts fail completely and verify Claus enters drum-by-drum layer isolation
    setTime(startOffset + 8.1 * beatSec)
    session.step(0.016)
    expect(session.getSnapshot().progress.isolation).toBeNull()

    setTime(startOffset + 16.1 * beatSec)
    session.step(0.016)
    const snap = session.getSnapshot()
    expect(snap.progress.isolation?.label).toBe('Kick')
    expect(session.outcomeBanner?.outcome.isolationTransition).toBe('entered')
  })

  it('stops scheduling boss drums once the boss has been defeated', () => {
    const { clock, setTime } = createFakeClock()
    const { backing, scheduledBossDrumVoices } = createSpyBacking()
    const session = new GameSession({ clock, backing })

    session.setMode('traversal')
    session.setTraversalSong('level-1-kick-snare')
    const lastIndex = session.getSnapshot().progress.sections.length - 1
    session.jumpToSection(lastIndex)
    const beatSec = 60 / session.getSnapshot().bpm
    const startOffset = 0.05 + 4 * beatSec

    // Simulate defeating Claus and stepping into the post-victory loop
    session.bossDefeatedAgeSec = 0
    for (let beat = 0.1; beat <= 4.5; beat += 0.25) {
      setTime(startOffset + beat * beatSec)
      session.step(0.016)
    }
    expect(scheduledBossDrumVoices).toEqual([])
  })

  it('hit-tests top-down spatial drum kit pads accurately for direct mouse/touch triggering', () => {
    expect(hitTestSpatialKit({ x: 0.39 * 480, y: 0.68 * 150, width: 480, height: 150 })).toBe(
      'snare',
    )
    expect(hitTestSpatialKit({ x: 0.54 * 480, y: 0.78 * 150, width: 480, height: 150 })).toBe(
      'kick',
    )
    expect(hitTestSpatialKit({ x: 4, y: 4, width: 480, height: 150 })).toBeNull()
  })
})
