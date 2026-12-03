import { describe, expect, it } from 'vitest'
import type { PerformanceEvent } from '../music-core'
import {
  AvSynthVisualState,
  DEFAULT_AV_SYNTH_PRESETS,
  clampAvSynthPatch,
  computeLfoFrequencyHz,
  evaluateEnvelope,
  evaluateLfo,
  resolveLfoVisualTarget,
  sampleWaveform,
} from './index'

function makePianoEvent(
  overrides: Partial<PerformanceEvent>,
): PerformanceEvent {
  return {
    id: 1,
    kind: 'note-on',
    instrument: 'piano',
    midiNote: 60,
    velocity: 0.85,
    source: 'keyboard',
    realTimeMs: 100,
    audioTimeSec: 0.1,
    receivedAtMs: 100,
    ...overrides,
  }
}

describe('AV Synth patch & modulation', () => {
  it('clamps out-of-range patch fields and resolves auto LFO visual targets', () => {
    const base = DEFAULT_AV_SYNTH_PRESETS[0]
    const clamped = clampAvSynthPatch({
      ...base,
      gain: 5,
      osc: {
        ...base.osc,
        octaveOffset: 9,
        detuneCents: -20,
        subLevel: 2,
      },
      filter: {
        ...base.filter,
        cutoffHz: 20,
        resonance: 99,
      },
      visual: {
        ...base.visual,
        hueBase: -30,
      },
    })

    expect(clamped.gain).toBe(1)
    expect(clamped.osc.octaveOffset).toBe(2)
    expect(clamped.osc.detuneCents).toBe(0)
    expect(clamped.osc.subLevel).toBe(1)
    expect(clamped.filter.cutoffHz).toBe(120)
    expect(clamped.filter.resonance).toBe(18)
    expect(clamped.visual.hueBase).toBe(330)

    expect(resolveLfoVisualTarget({ audioTarget: 'pitch', visualTarget: 'auto' })).toBe('wobble')
    expect(resolveLfoVisualTarget({ audioTarget: 'filter', visualTarget: 'auto' })).toBe('glow-pulse')
    expect(resolveLfoVisualTarget({ audioTarget: 'amp', visualTarget: 'auto' })).toBe('scale-breath')
    expect(resolveLfoVisualTarget({ audioTarget: 'filter', visualTarget: 'hue-shift' })).toBe('hue-shift')
  })

  it('evaluates beat-synced and free-Hz LFOs deterministically', () => {
    const hz = computeLfoFrequencyHz({
      lfo: { rateMode: 'sync', rateHz: 2, syncDivision: '1/4' },
      bpm: 120,
    })
    expect(hz).toBeCloseTo(2, 5)

    expect(sampleWaveform('square', 0.1)).toBe(1)
    expect(sampleWaveform('square', 0.6)).toBe(-1)
    expect(sampleWaveform('sine', 0.25)).toBeCloseTo(1, 5)
    expect(sampleWaveform('triangle', 0.25)).toBeCloseTo(1, 5)

    const baseLfo = DEFAULT_AV_SYNTH_PRESETS[0].lfo
    const disabled = evaluateLfo({
      lfo: { ...baseLfo, enabled: false },
      timeSec: 0.25,
      bpm: 120,
    })
    expect(disabled.value).toBe(0)
  })

  it('evaluates ADSR envelope through attack, decay, sustain, release, and finished', () => {
    const env = { attackSec: 0.1, decaySec: 0.2, sustain: 0.5, releaseSec: 0.4 }

    expect(evaluateEnvelope({ env, ageSec: 0.05, releasedAgeSec: null })).toEqual({
      level: 0.5,
      stage: 'attack',
    })
    expect(evaluateEnvelope({ env, ageSec: 0.2, releasedAgeSec: null }).stage).toBe('decay')
    expect(evaluateEnvelope({ env, ageSec: 0.5, releasedAgeSec: null })).toEqual({
      level: 0.5,
      stage: 'sustain',
    })

    const releasing = evaluateEnvelope({
      env,
      ageSec: 0.5,
      releasedAgeSec: 0.2,
      releaseStartLevel: 0.5,
    })
    expect(releasing.stage).toBe('release')
    expect(releasing.level).toBeGreaterThan(0)
    expect(releasing.level).toBeLessThan(0.5)

    expect(
      evaluateEnvelope({
        env,
        ageSec: 1.0,
        releasedAgeSec: 0.45,
        releaseStartLevel: 0.5,
      }),
    ).toEqual({ level: 0, stage: 'finished' })
  })
})

describe('AvSynthVisualState', () => {
  it('tracks held notes, respects sustain pedal, and prunes after release', () => {
    const patch = {
      ...DEFAULT_AV_SYNTH_PRESETS[0],
      env: { attackSec: 0.02, decaySec: 0.1, sustain: 0.7, releaseSec: 0.15 },
    }
    const state = new AvSynthVisualState()

    state.handleEvent({ event: makePianoEvent({ kind: 'sustain', sustainPressed: true }), patch })
    state.handleEvent({ event: makePianoEvent({ kind: 'note-on', midiNote: 64 }), patch })
    expect(state.notes).toHaveLength(1)
    expect(state.motes.length).toBeGreaterThan(0)

    // Key released while sustain is held should keep note ringing
    state.handleEvent({ event: makePianoEvent({ kind: 'note-off', midiNote: 64 }), patch })
    expect(state.notes[0].releasedAgeSec).toBeNull()

    // Releasing sustain triggers release phase and eventual pruning
    state.handleEvent({ event: makePianoEvent({ kind: 'sustain', sustainPressed: false }), patch })
    expect(state.notes[0].releasedAgeSec).toBe(0)

    state.step({ dtSec: 0.1, patch })
    state.step({ dtSec: 0.1, patch })
    expect(state.notes).toHaveLength(0)
  })
})
