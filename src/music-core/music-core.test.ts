import { describe, expect, it, vi } from 'vitest'
import {
  DRUM_VOICES,
  DRUM_VOICE_BY_ID,
  PerformanceEventBus,
  mapRealTimeToAudioTime,
  midiVelocityToNormalized,
  normalizeVelocity,
  type PerformanceEvent,
} from './index'

describe('music-core clock utilities', () => {
  it('maps real-time timestamps into the audio clock domain with calibration offset', () => {
    const audioTime = mapRealTimeToAudioTime({
      eventRealTimeMs: 1020,
      anchorRealTimeMs: 1000,
      anchorAudioTimeSec: 5.5,
      calibrationOffsetMs: -5,
    })

    expect(audioTime).toBeCloseTo(5.515, 6)
  })

  it('never returns negative audio time for timestamps preceding audio start', () => {
    const audioTime = mapRealTimeToAudioTime({
      eventRealTimeMs: 100,
      anchorRealTimeMs: 5000,
      anchorAudioTimeSec: 0.2,
    })

    expect(audioTime).toBe(0)
  })

  it('normalizes MIDI and floating-point velocities into [0, 1]', () => {
    expect(midiVelocityToNormalized(0)).toBe(0)
    expect(midiVelocityToNormalized(127)).toBe(1)
    expect(midiVelocityToNormalized(64)).toBeCloseTo(64 / 127, 5)
    expect(normalizeVelocity(-0.5)).toBe(0)
    expect(normalizeVelocity(1.5)).toBe(1)
  })
})

describe('PerformanceEventBus', () => {
  it('delivers events to subscribers and maintains bounded history', () => {
    const bus = new PerformanceEventBus(2)
    const received: PerformanceEvent[] = []
    const unsubscribe = bus.subscribe((event) => {
      received.push(event)
    })

    const makeEvent = (voice: 'kick' | 'snare' | 'crash'): PerformanceEvent => ({
      id: bus.allocateId(),
      kind: 'note-on',
      voice,
      velocity: 0.8,
      source: 'midi',
      realTimeMs: 100,
      audioTimeSec: 1.0,
      receivedAtMs: 101,
    })

    bus.emit(makeEvent('kick'))
    bus.emit(makeEvent('snare'))
    bus.emit(makeEvent('crash'))

    expect(received).toHaveLength(3)
    expect(bus.getHistory().map((e) => e.voice)).toEqual(['snare', 'crash'])

    const spy = vi.fn()
    bus.subscribe(spy)
    unsubscribe()
    bus.emit(makeEvent('kick'))

    expect(received).toHaveLength(3)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('exposes complete metadata for all drum voices', () => {
    expect(DRUM_VOICES.length).toBeGreaterThanOrEqual(9)
    expect(DRUM_VOICE_BY_ID.kick.defaultMidiNotes).toContain(36)
    expect(DRUM_VOICE_BY_ID.snare.defaultMidiNotes).toContain(38)
  })
})
