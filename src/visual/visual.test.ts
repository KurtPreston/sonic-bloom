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
})
