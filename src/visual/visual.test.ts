import { describe, expect, it } from 'vitest'
import type { PerformanceEvent } from '../music-core'
import { VisualStageState } from './index'

function makeHit(
  voice: PerformanceEvent['voice'],
  velocity = 0.8,
): PerformanceEvent {
  return {
    id: 1,
    kind: 'note-on',
    voice,
    velocity,
    source: 'midi',
    realTimeMs: 100,
    audioTimeSec: 0.1,
    receivedAtMs: 100,
  }
}

describe('VisualStageState', () => {
  it('awakens bloom energy on hits and decays back toward dormant over time', () => {
    const stage = new VisualStageState()
    expect(stage.bloomEnergy).toBe(0)

    stage.handleEvent(makeHit('kick', 0.9))
    expect(stage.bloomEnergy).toBeGreaterThan(0.25)
    expect(stage.groundPulse).toBeGreaterThan(0.5)
    expect(stage.effects).toHaveLength(1)
    expect(stage.effects[0]?.kind).toBe('shockwave')

    // Advance enough steps to decay back to dormant
    for (let i = 0; i < 60; i += 1) {
      stage.step(0.05)
    }

    expect(stage.bloomEnergy).toBe(0)
    expect(stage.effects).toHaveLength(0)
  })

  it('visually chokes active open hi-hat effects when a closed hi-hat lands', () => {
    const stage = new VisualStageState()
    stage.handleEvent(makeHit('hihat-open', 0.85))
    expect(stage.effects[0]?.choked).toBe(false)

    stage.handleEvent(makeHit('hihat-closed', 0.85))
    const openEffect = stage.effects.find((e) => e.voice === 'hihat-open')
    expect(openEffect?.choked).toBe(true)
  })

  it('ignores note-off and unmapped events without crashing', () => {
    const stage = new VisualStageState()
    stage.handleEvent({
      ...makeHit(undefined, 0.8),
      midiNote: 99,
    })
    stage.handleEvent({
      ...makeHit('snare', 0),
      kind: 'note-off',
    })

    expect(stage.effects).toHaveLength(0)
    expect(stage.bloomEnergy).toBe(0)
  })

  it('sustains piano visuals while held or while sustain pedal is down and dissolves on release', () => {
    const stage = new VisualStageState()
    stage.handleEvent({
      id: 1,
      kind: 'sustain',
      instrument: 'piano',
      sustainPressed: true,
      velocity: 0,
      source: 'midi',
      realTimeMs: 100,
      audioTimeSec: 0.1,
      receivedAtMs: 100,
    })
    stage.handleEvent({
      id: 2,
      kind: 'note-on',
      instrument: 'piano',
      midiNote: 60,
      velocity: 0.8,
      source: 'midi',
      realTimeMs: 110,
      audioTimeSec: 0.11,
      receivedAtMs: 110,
    })
    stage.handleEvent({
      id: 3,
      kind: 'note-off',
      instrument: 'piano',
      midiNote: 60,
      velocity: 0,
      source: 'midi',
      realTimeMs: 200,
      audioTimeSec: 0.2,
      receivedAtMs: 200,
    })

    // Still sustained visually because sustain pedal is down
    expect(stage.pianoNotes).toHaveLength(1)
    expect(stage.pianoNotes[0]?.releasedAgeSec).toBeNull()

    // Lift sustain pedal and advance time past release duration
    stage.handleEvent({
      id: 4,
      kind: 'sustain',
      instrument: 'piano',
      sustainPressed: false,
      velocity: 0,
      source: 'midi',
      realTimeMs: 300,
      audioTimeSec: 0.3,
      receivedAtMs: 300,
    })
    expect(stage.pianoNotes[0]?.releasedAgeSec).toBe(0)

    for (let i = 0; i < 20; i += 1) {
      stage.step(0.05)
    }
    expect(stage.pianoNotes).toHaveLength(0)
  })
})
