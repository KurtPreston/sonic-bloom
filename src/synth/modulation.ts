import type {
  LfoSyncDivision,
  SynthEnvelopeConfig,
  SynthLfoConfig,
  SynthWaveform,
} from './patch'

const BEATS_PER_CYCLE: Readonly<Record<LfoSyncDivision, number>> = {
  '2bar': 8,
  '1bar': 4,
  '1/2': 2,
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
}

// Compute an LFO's frequency in Hz from either free Hz mode or musical beat sync
export function computeLfoFrequencyHz({
  lfo,
  bpm,
}: {
  readonly lfo: Pick<SynthLfoConfig, 'rateMode' | 'rateHz' | 'syncDivision'>
  readonly bpm: number
}): number {
  if (lfo.rateMode === 'hz') {
    return Math.max(0.05, lfo.rateHz)
  }
  const safeBpm = Math.max(30, bpm)
  const beatsPerSec = safeBpm / 60
  const cycleBeats = BEATS_PER_CYCLE[lfo.syncDivision]
  return beatsPerSec / cycleBeats
}

// Sample a standard waveform at phase in [0..1), returning a bipolar value in [-1..1]
export function sampleWaveform(waveform: SynthWaveform, phase: number): number {
  const wrapped = ((phase % 1) + 1) % 1
  if (waveform === 'sine') {
    return Math.sin(wrapped * Math.PI * 2)
  } else if (waveform === 'triangle') {
    if (wrapped < 0.25) {
      return wrapped * 4
    } else if (wrapped < 0.75) {
      return 2 - wrapped * 4
    }
    return wrapped * 4 - 4
  } else if (waveform === 'sawtooth') {
    return wrapped * 2 - 1
  }
  return wrapped < 0.5 ? 1 : -1
}

// Evaluate an LFO deterministically at a given audioTimeSec so audio and visuals stay phase-locked
export function evaluateLfo({
  lfo,
  timeSec,
  bpm,
}: {
  readonly lfo: SynthLfoConfig
  readonly timeSec: number
  readonly bpm: number
}): { readonly value: number; readonly phase: number; readonly frequencyHz: number } {
  const frequencyHz = computeLfoFrequencyHz({ lfo, bpm })
  const phase = ((timeSec * frequencyHz) % 1 + 1) % 1
  if (!lfo.enabled || lfo.depth <= 0) {
    return { value: 0, phase, frequencyHz }
  }
  return {
    value: sampleWaveform(lfo.waveform, phase) * lfo.depth,
    phase,
    frequencyHz,
  }
}

export interface EnvelopeSample {
  readonly level: number
  readonly stage: 'attack' | 'decay' | 'sustain' | 'release' | 'finished'
}

// Evaluate an ADSR envelope deterministically for visual lifecycle and release-level continuity
export function evaluateEnvelope({
  env,
  ageSec,
  releasedAgeSec,
  releaseStartLevel,
}: {
  readonly env: SynthEnvelopeConfig
  readonly ageSec: number
  readonly releasedAgeSec: number | null
  readonly releaseStartLevel?: number
}): EnvelopeSample {
  if (releasedAgeSec !== null) {
    const relDur = Math.max(0.01, env.releaseSec)
    if (releasedAgeSec >= relDur) {
      return { level: 0, stage: 'finished' }
    }
    const startLevel = releaseStartLevel ?? env.sustain
    const progress = Math.max(0, releasedAgeSec / relDur)
    // Exponential-feeling curve matching Web Audio release fade
    const level = startLevel * Math.pow(1 - progress, 1.8)
    return { level: Math.max(0, level), stage: 'release' }
  }

  const attack = Math.max(0.004, env.attackSec)
  if (ageSec < attack) {
    return { level: Math.max(0, ageSec / attack), stage: 'attack' }
  }

  const decayElapsed = ageSec - attack
  const decay = Math.max(0.01, env.decaySec)
  if (decayElapsed < decay) {
    const progress = decayElapsed / decay
    const level = 1 - (1 - env.sustain) * progress
    return { level, stage: 'decay' }
  }

  return { level: env.sustain, stage: 'sustain' }
}
