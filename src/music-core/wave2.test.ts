import { describe, expect, it } from 'vitest'
import {
  BOSS_ECHO_FIXTURE,
  BeatTransport,
  OnsetJudge,
  TIMING_WINDOW_PRESETS,
  TRAVERSAL_FIXTURES,
  applyJudgmentToStats,
  computeAccuracyPercent,
  createInitialPerformanceStats,
} from './index'

describe('BeatTransport', () => {
  it('advances from count-in into looping measures and preserves beat across BPM changes', () => {
    const transport = new BeatTransport({
      bpm: 120,
      beatsPerMeasure: 4,
      loopBeats: 16,
      countInBeats: 4,
    })

    transport.start(10)
    // At 120 BPM (2 beats/sec), 1 second into a 4-beat count-in is rawBeat -2
    const countIn = transport.getPosition(11)
    expect(countIn.inCountIn).toBe(true)
    expect(countIn.rawBeat).toBeCloseTo(-2, 5)

    // At t=12s we are at beat 0 (measure 1, beat 1)
    const startPos = transport.getPosition(12)
    expect(startPos.inCountIn).toBe(false)
    expect(startPos.measure).toBe(1)
    expect(startPos.beatInLoop).toBeCloseTo(0, 5)

    // Change BPM smoothly at beat 4 (t=14s) from 120 to 60 BPM (1 beat/sec)
    transport.setBpm(60, 14)
    const atChange = transport.getPosition(14)
    expect(atChange.rawBeat).toBeCloseTo(4, 5)

    // 2 seconds later at 60 BPM should be beat 6
    const afterChange = transport.getPosition(16)
    expect(afterChange.rawBeat).toBeCloseTo(6, 5)
    expect(afterChange.measure).toBe(2)
  })

  it('freezes beat position while paused and resumes cleanly after arbitrary idle time', () => {
    const transport = new BeatTransport({
      bpm: 120,
      beatsPerMeasure: 4,
      loopBeats: 16,
      countInBeats: 4,
    })

    transport.start(10)
    // At t=13s (2 beats/sec), rawBeat = 2
    transport.pause(13)
    expect(transport.isRunning()).toBe(false)
    expect(transport.isPaused()).toBe(true)
    expect(transport.getRawBeat(50)).toBeCloseTo(2, 5)

    // Resume 40 seconds later; beat should still start at 2 and advance normally
    transport.resume(53)
    expect(transport.isRunning()).toBe(true)
    expect(transport.isPaused()).toBe(false)
    expect(transport.getRawBeat(54)).toBeCloseTo(4, 5)
  })
})

describe('OnsetJudge', () => {
  it('supports simultaneous hits, distinguishes early vs late, and detects misses and extras', () => {
    const fixture = TRAVERSAL_FIXTURES[0]
    const judge = new OnsetJudge({
      expected: fixture.expectedDrums,
      loopBeats: fixture.totalBeats,
      windows: TIMING_WINDOW_PRESETS.standard,
    })

    // At 120 BPM (500ms per beat), beat 0 expects both kick and hihat-closed simultaneously
    const kickHit = judge.evaluateHit({ voice: 'kick', rawBeat: -0.02, bpm: 120 })
    const hhHit = judge.evaluateHit({ voice: 'hihat-closed', rawBeat: 0.14, bpm: 120 })
    const extraHit = judge.evaluateHit({ voice: 'crash', rawBeat: 0.0, bpm: 120 })

    expect(kickHit.grade).toBe('perfect')
    expect(kickHit.deltaMs).toBeCloseTo(-10, 1)
    expect(hhHit.grade).toBe('good')
    expect(hhHit.timing).toBe('late')
    expect(extraHit.grade).toBe('extra')

    // Sweeping past beat 0.5 + good window should report the missed beat-0.5 hi-hat
    const misses = judge.collectMisses(0.85, 120)
    expect(misses.some((m) => m.voice === 'hihat-closed' && m.beat === 0.5)).toBe(true)
  })

  it('ignores boss telegraph notes in Boss Echo fixture and only judges player echo notes', () => {
    const judge = new OnsetJudge({
      expected: BOSS_ECHO_FIXTURE.expectedDrums,
      loopBeats: BOSS_ECHO_FIXTURE.totalBeats,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    // Beat 0 is a boss kick (not expected from player) -> extra if played early
    const duringBoss = judge.evaluateHit({ voice: 'kick', rawBeat: 0, bpm: 82 })
    expect(duringBoss.grade).toBe('extra')

    // Beat 4 is the player's echo kick -> perfect
    const duringEcho = judge.evaluateHit({ voice: 'kick', rawBeat: 4, bpm: 82 })
    expect(duringEcho.grade).toBe('perfect')
  })
})

describe('Consequence policies', () => {
  it('keeps Flow forgiving while Challenge fails when energy depletes', () => {
    const miss = {
      grade: 'miss' as const,
      voice: 'kick' as const,
      deltaMs: 120,
      timing: 'late' as const,
      beat: 0,
      loopIteration: 0,
    }

    let flowState = createInitialPerformanceStats()
    let challengeState = createInitialPerformanceStats()

    for (let i = 0; i < 4; i += 1) {
      flowState = applyJudgmentToStats({ state: flowState, judgment: miss, policy: 'flow' })
      challengeState = applyJudgmentToStats({
        state: challengeState,
        judgment: miss,
        policy: 'challenge',
      })
    }

    expect(flowState.failed).toBe(false)
    expect(flowState.energy).toBeGreaterThanOrEqual(0.25)
    expect(challengeState.failed).toBe(true)
    expect(computeAccuracyPercent(flowState)).toBe(0)
  })
})
