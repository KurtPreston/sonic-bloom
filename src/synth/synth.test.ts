import { describe, expect, it } from 'vitest'
import type { WebAudioClock } from '../audio'
import type { PerformanceEvent } from '../music-core'
import {
  AvSynthVisualState,
  DEFAULT_AV_SYNTH_PRESETS,
  WebAudioAvSynthEngine,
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

interface RecordedParamEvent {
  readonly op: 'set' | 'linear' | 'exp' | 'target'
  readonly value: number
  readonly time: number
}

function createFakeAudioContext(currentTime = 1.0) {
  const gainParams: { value: number; events: RecordedParamEvent[] }[] = []

  const makeParam = (initialValue: number) => {
    const record = { value: initialValue, events: [] as RecordedParamEvent[] }
    const param = {
      get value() {
        return record.value
      },
      set value(v: number) {
        record.value = v
      },
      setValueAtTime(value: number, time: number) {
        record.events.push({ op: 'set', value, time })
      },
      linearRampToValueAtTime(value: number, time: number) {
        record.events.push({ op: 'linear', value, time })
      },
      exponentialRampToValueAtTime(value: number, time: number) {
        record.events.push({ op: 'exp', value, time })
      },
      setTargetAtTime(value: number, time: number) {
        record.events.push({ op: 'target', value, time })
      },
      cancelScheduledValues(cancelTime: number) {
        record.events = record.events.filter((e) => e.time < cancelTime)
      },
    }
    return { param, record }
  }

  const context = {
    state: 'running' as AudioContextState,
    currentTime,
    destination: {},
    createGain() {
      const { param, record } = makeParam(1.0)
      gainParams.push(record)
      return { gain: param, connect() {} }
    },
    createAnalyser() {
      return { fftSize: 256, smoothingTimeConstant: 0.72, connect() {} }
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        Q: makeParam(1).param,
        frequency: makeParam(1000).param,
        connect() {},
      }
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(440).param,
        detune: makeParam(0).param,
        connect() {},
        start() {},
        stop() {},
        onended: null,
      }
    },
  } as unknown as AudioContext

  const clock = {
    getContext: () => context,
  } as unknown as WebAudioClock

  return { clock, gainParams }
}

describe('WebAudioAvSynthEngine.scheduleNote', () => {
  it('releases from sustain level instead of spiking to default GainNode value 1.0', () => {
    const { clock, gainParams } = createFakeAudioContext(1.0)
    const bassPatch = DEFAULT_AV_SYNTH_PRESETS.find((p) => p.id === 'saw-horizon-bass')!
    const engine = new WebAudioAvSynthEngine({ clock, initialPatch: bassPatch })

    // Schedule a note starting in the future (lookahead) whose duration reaches sustain
    engine.scheduleNote({
      midiNote: 45,
      velocity: 0.88,
      startTimeSec: 1.12,
      durationSec: 0.98,
    })

    // masterGain is index 0; envGain is the first gain node created inside buildVoice (index 1)
    const envEvents = gainParams[1].events
    const peakGain = 0.88 * 0.55
    const sustainGain = peakGain * bassPatch.env.sustain

    // Every scheduled envelope value must stay at or below peakGain (never jumping to 1.0)
    for (const ev of envEvents) {
      expect(ev.value).toBeLessThanOrEqual(peakGain + 1e-6)
    }

    const releaseAnchor = envEvents.find((ev) => ev.op === 'set' && Math.abs(ev.time - 2.1) < 1e-6)
    expect(releaseAnchor?.value).toBeCloseTo(sustainGain, 5)
  })

  it('smoothly truncates attack and decay ramps when note duration ends early', () => {
    const { clock, gainParams } = createFakeAudioContext(1.0)
    const padPatch = DEFAULT_AV_SYNTH_PRESETS.find((p) => p.id === 'warm-sine-pad')!
    const engine = new WebAudioAvSynthEngine({ clock, initialPatch: padPatch })

    // Duration shorter than attackSec (0.22s): should linearly ramp to partial attack then release
    engine.scheduleNote({
      midiNote: 48,
      velocity: 0.8,
      startTimeSec: 1.1,
      durationSec: 0.11,
    })

    const attackEnvEvents = gainParams[1].events
    const peakGain = 0.8 * 0.55
    const attackEndRamp = attackEnvEvents.find(
      (ev) => ev.op === 'linear' && Math.abs(ev.time - 1.21) < 1e-6,
    )
    expect(attackEndRamp).toBeDefined()
    expect(attackEndRamp!.value).toBeGreaterThan(0.0008)
    expect(attackEndRamp!.value).toBeLessThan(peakGain)

    // Duration inside decay phase (0.22s < 0.4s < 0.67s): should decay to intermediate level
    const prevCount = gainParams.length
    engine.scheduleNote({
      midiNote: 48,
      velocity: 0.8,
      startTimeSec: 2.0,
      durationSec: 0.4,
    })

    const decayEnvEvents = gainParams[prevCount].events
    const sustainGain = peakGain * padPatch.env.sustain
    const decayEndRamp = decayEnvEvents.find(
      (ev) => ev.op === 'exp' && Math.abs(ev.time - 2.4) < 1e-6,
    )
    expect(decayEndRamp).toBeDefined()
    expect(decayEndRamp!.value).toBeLessThan(peakGain)
    expect(decayEndRamp!.value).toBeGreaterThan(sustainGain)
  })
})
