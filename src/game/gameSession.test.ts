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
    const bootsAndCatsIndex = session
      .getSnapshot()
      .progress.sections.findIndex((s) => s.id === 'boots-1c')
    expect(bootsAndCatsIndex).toBeGreaterThan(0)

    session.jumpToSection(bootsAndCatsIndex)
    const beatSec = 60 / session.getSnapshot().bpm
    const startOffset = 0.05 + 4 * beatSec

    // Step across the 1-bar call (beats 0..4) and verify Boots plays boots-and-cats (kick-hat-snare-hat)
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

    // Let two 2-bar boss attempts fail completely and verify Boots enters drum-by-drum layer isolation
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

  it('keeps stats frozen with zero post-victory misses while waiting on the victory screen', () => {
    const { clock, setTime } = createFakeClock()
    const { backing } = createSpyBacking()
    const session = new GameSession({ clock, backing })

    session.setMode('traversal')
    session.setTraversalSong('level-1-kick-snare')
    const lastIndex = session.getSnapshot().progress.sections.length - 1
    session.jumpToSection(lastIndex)

    const beatSec = 60 / session.getSnapshot().bpm
    const startOffset = 0.05 + 4 * beatSec
    const finalRun = session.getActiveRun()

    // Perform every player note in the final boss section on time
    let eventId = 1
    for (const note of finalRun.section.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      const hitSec = startOffset + (finalRun.startBeat + note.beat) * beatSec
      setTime(hitSec)
      session.handlePerformanceEvent({
        id: eventId++,
        kind: 'note-on',
        instrument: 'drums',
        voice: note.voice,
        velocity: 0.9,
        audioTimeSec: hitSec,
        realTimeMs: hitSec * 1000,
        receivedAtMs: hitSec * 1000,
        source: 'keyboard',
      })
    }

    // Cross endBeat to trigger victory
    setTime(startOffset + (finalRun.endBeat + 0.05) * beatSec)
    session.step(0.016)
    expect(session.getSnapshot().progress.songCompleted).toBe(true)
    const statsAtVictory = { ...session.getSnapshot().stats }

    // Sit idle on the victory screen for 2 full loops (64 beats) and also jam a few drum hits
    for (let beat = finalRun.endBeat + 1; beat <= finalRun.endBeat + 64; beat += 2) {
      setTime(startOffset + beat * beatSec)
      session.step(0.016)
    }
    const jamSec = startOffset + (finalRun.endBeat + 65) * beatSec
    setTime(jamSec)
    session.handlePerformanceEvent({
      id: eventId++,
      kind: 'note-on',
      instrument: 'drums',
      voice: 'kick',
      velocity: 0.85,
      audioTimeSec: jamSec,
      realTimeMs: jamSec * 1000,
      receivedAtMs: jamSec * 1000,
      source: 'keyboard',
    })

    // Stats remain identical to level completion and no new obstacles spawn
    expect(session.getSnapshot().stats).toEqual(statsAtVictory)
    expect(session.getActiveRun().section.expectedDrums).toEqual([])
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

describe('GameSession adaptive tempo', () => {
  function failAttempts(count: number) {
    const { clock, setTime } = createFakeClock()
    const { backing } = createSpyBacking()
    const session = new GameSession({ clock, backing })
    session.setMode('traversal')
    session.setTraversalSong('horizon-bloom')
    session.start()
    const baseBpm = session.getSnapshot().bpm
    let t = 0.05 + (4 * 60) / baseBpm
    const seen: number[] = []
    for (let i = 0; i < count; i++) {
      // Each failed attempt step lands just past the section end at the current tempo
      const beatSec = 60 / session.getSnapshot().bpm
      t += 4.1 * beatSec
      setTime(t)
      session.step(0.016)
      seen.push(session.getSnapshot().bpm)
      t -= 0.1 * beatSec
    }
    return { session, baseBpm, seen }
  }

  it('keeps tempo until repeated failures, then steps down only at attempt boundaries', () => {
    const { session, baseBpm, seen } = failAttempts(3)
    expect(seen[0]).toBe(baseBpm)
    const snap = session.getSnapshot()
    expect(snap.tempoScale).toBeLessThan(1)
    expect(snap.bpm).toBeCloseTo(snap.recommendedBpm, 5)
    expect(snap.bpm).toBeLessThan(baseBpm)
  })

  it('schedules the slowed section chord and arpeggio at the new BPM in sync with metronome clicks', () => {
    const { clock, setTime } = createFakeClock()
    const { backing } = createSpyBacking()
    const scheduleChord = backing.scheduleChord as ReturnType<typeof vi.fn>
    const scheduleClick = backing.scheduleClick as ReturnType<typeof vi.fn>
    const session = new GameSession({ clock, backing })
    session.setMode('traversal')
    session.setTraversalSong('horizon-bloom')
    session.start()

    const baseBpm = session.getSnapshot().bpm
    let t = 0.05 + (4 * 60) / baseBpm

    // Fail 3 attempts so adaptive tempo steps down on the 3rd boundary
    for (let i = 0; i < 3; i += 1) {
      const beatSec = 60 / session.getSnapshot().bpm
      t += 4.05 * beatSec
      setTime(t)
      session.step(0.016)
      t -= 0.05 * beatSec
    }

    const slowedBpm = session.getSnapshot().bpm
    expect(slowedBpm).toBeLessThan(baseBpm)

    // The chord scheduled on the boundary frame must use the new slowed BPM and duration
    const chordCall = scheduleChord.mock.calls.at(-1)?.[0]
    expect(chordCall).toBeDefined()
    expect(chordCall.bpm).toBeCloseTo(slowedBpm, 5)
    expect(chordCall.durationSec).toBeCloseTo((chordCall.chord.durationBeats * 60) / slowedBpm, 5)

    // Advance one beat at the slowed tempo and verify the metronome click lands on the arpeggio grid
    const slowedBeatSec = 60 / slowedBpm
    scheduleClick.mockClear()
    setTime(t + 1.0 * slowedBeatSec)
    session.step(0.016)
    const nextClick = scheduleClick.mock.calls.at(-1)?.[0]
    expect(nextClick).toBeDefined()
    expect(nextClick.timeSec).toBeCloseTo(chordCall.startTimeSec + slowedBeatSec, 5)
  })

  it('does not change tempo when adaptive mastery is disabled', () => {
    const { clock, setTime } = createFakeClock()
    const { backing } = createSpyBacking()
    const session = new GameSession({ clock, backing, adaptiveMastery: false })
    session.setMode('traversal')
    session.setTraversalSong('horizon-bloom')
    session.start()
    const baseBpm = session.getSnapshot().bpm
    const beatSec = 60 / baseBpm
    setTime(0.05 + 4 * beatSec + 4.1 * beatSec)
    session.step(0.016)
    setTime(0.05 + 4 * beatSec + 8.1 * beatSec)
    session.step(0.016)
    expect(session.getSnapshot().bpm).toBe(baseBpm)
    expect(session.getSnapshot().tempoScale).toBe(1)
  })

  it('restarts the active phrase immediately on a miss in hardcore difficulty', () => {
    const { clock, setTime } = createFakeClock()
    const { backing } = createSpyBacking()
    const session = new GameSession({ clock, backing })
    session.setMode('traversal')
    session.setTraversalSong('horizon-bloom')
    session.setDifficulty('hardcore')
    expect(session.getSnapshot().difficulty).toBe('hardcore')
    expect(session.getSnapshot().adaptiveEnabled).toBe(false)

    session.start()
    const beatSec = 60 / session.getSnapshot().bpm
    // Advance past the first expected note's miss window (count-in 4 beats + ~0.5 beats)
    setTime(0.05 + 4.6 * beatSec)
    session.step(0.016)

    // Hardcore restarts the phrase back into count-in (rawBeat < 0) on the first miss
    expect(session.getSnapshot().position.rawBeat).toBeLessThan(0)
    expect(backing.playPhraseOutcomeStinger).toHaveBeenCalledWith('retrying')
  })
})
