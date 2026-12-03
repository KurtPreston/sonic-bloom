export type SynthWaveform = 'sine' | 'triangle' | 'sawtooth' | 'square'

export type SynthFilterType = 'lowpass' | 'bandpass' | 'highpass'

export type LfoRateMode = 'hz' | 'sync'

export type LfoSyncDivision = '2bar' | '1bar' | '1/2' | '1/4' | '1/8' | '1/16'

export type LfoAudioTarget = 'pitch' | 'filter' | 'amp'

export type LfoVisualTarget =
  | 'auto'
  | 'wobble'
  | 'glow-pulse'
  | 'scale-breath'
  | 'drift-sway'
  | 'hue-shift'

export type SynthVisualRenderMode = 'orbs' | 'wave' | 'ribbons' | 'pillars'

export interface SynthOscillatorConfig {
  readonly waveform: SynthWaveform
  readonly octaveOffset: number
  readonly unisonVoices: 1 | 2 | 3
  readonly detuneCents: number
  readonly subLevel: number
}

export interface SynthFilterConfig {
  readonly type: SynthFilterType
  readonly cutoffHz: number
  readonly resonance: number
  readonly envAmountHz: number
}

export interface SynthEnvelopeConfig {
  readonly attackSec: number
  readonly decaySec: number
  readonly sustain: number
  readonly releaseSec: number
}

export interface SynthLfoConfig {
  readonly enabled: boolean
  readonly waveform: SynthWaveform
  readonly rateMode: LfoRateMode
  readonly rateHz: number
  readonly syncDivision: LfoSyncDivision
  readonly depth: number
  readonly audioTarget: LfoAudioTarget
  readonly visualTarget: LfoVisualTarget
}

export interface SynthVisualConfig {
  readonly renderMode: SynthVisualRenderMode
  readonly hueBase: number
  readonly hueSpread: number
  readonly scale: number
  readonly trailLength: number
}

export interface AvSynthPatch {
  readonly id: string
  readonly name: string
  readonly gain: number
  readonly osc: SynthOscillatorConfig
  readonly filter: SynthFilterConfig
  readonly env: SynthEnvelopeConfig
  readonly lfo: SynthLfoConfig
  readonly visual: SynthVisualConfig
}

export const SYNTH_WAVEFORMS: readonly SynthWaveform[] = [
  'sine',
  'triangle',
  'sawtooth',
  'square',
]

export const SYNTH_FILTER_TYPES: readonly SynthFilterType[] = [
  'lowpass',
  'bandpass',
  'highpass',
]

export const LFO_SYNC_DIVISIONS: readonly LfoSyncDivision[] = [
  '2bar',
  '1bar',
  '1/2',
  '1/4',
  '1/8',
  '1/16',
]

export const LFO_AUDIO_TARGETS: readonly LfoAudioTarget[] = [
  'pitch',
  'filter',
  'amp',
]

export const LFO_VISUAL_TARGETS: readonly LfoVisualTarget[] = [
  'auto',
  'wobble',
  'glow-pulse',
  'scale-breath',
  'drift-sway',
  'hue-shift',
]

export const SYNTH_RENDER_MODES: readonly SynthVisualRenderMode[] = [
  'orbs',
  'wave',
  'ribbons',
  'pillars',
]

// Clamp a numeric value into [min, max] while guarding against NaN/Infinity
export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min
  }
  return Math.max(min, Math.min(max, value))
}

// Resolve an LFO's effective visual target, expanding 'auto' based on its audio target
export function resolveLfoVisualTarget(
  lfo: Pick<SynthLfoConfig, 'audioTarget' | 'visualTarget'>,
): Exclude<LfoVisualTarget, 'auto'> {
  if (lfo.visualTarget !== 'auto') {
    return lfo.visualTarget
  } else if (lfo.audioTarget === 'pitch') {
    return 'wobble'
  } else if (lfo.audioTarget === 'filter') {
    return 'glow-pulse'
  }
  return 'scale-breath'
}

// Clamp all numeric ranges of an AvSynthPatch so Web Audio and Canvas stay stable
export function clampAvSynthPatch(patch: AvSynthPatch): AvSynthPatch {
  const unisonRaw = Math.round(clampNumber(patch.osc.unisonVoices, 1, 3))
  const unisonVoices: 1 | 2 | 3 =
    unisonRaw === 1 ? 1 : unisonRaw === 2 ? 2 : 3

  return {
    id: patch.id.trim() || 'custom-patch',
    name: patch.name.trim() || 'Untitled Patch',
    gain: clampNumber(patch.gain, 0.05, 1),
    osc: {
      waveform: SYNTH_WAVEFORMS.includes(patch.osc.waveform)
        ? patch.osc.waveform
        : 'sine',
      octaveOffset: Math.round(clampNumber(patch.osc.octaveOffset, -2, 2)),
      unisonVoices,
      detuneCents: clampNumber(patch.osc.detuneCents, 0, 50),
      subLevel: clampNumber(patch.osc.subLevel, 0, 1),
    },
    filter: {
      type: SYNTH_FILTER_TYPES.includes(patch.filter.type)
        ? patch.filter.type
        : 'lowpass',
      cutoffHz: clampNumber(patch.filter.cutoffHz, 120, 12000),
      resonance: clampNumber(patch.filter.resonance, 0.5, 18),
      envAmountHz: clampNumber(patch.filter.envAmountHz, -4000, 6000),
    },
    env: {
      attackSec: clampNumber(patch.env.attackSec, 0.004, 2.5),
      decaySec: clampNumber(patch.env.decaySec, 0.02, 3.0),
      sustain: clampNumber(patch.env.sustain, 0, 1),
      releaseSec: clampNumber(patch.env.releaseSec, 0.02, 4.0),
    },
    lfo: {
      enabled: Boolean(patch.lfo.enabled),
      waveform: SYNTH_WAVEFORMS.includes(patch.lfo.waveform)
        ? patch.lfo.waveform
        : 'sine',
      rateMode: patch.lfo.rateMode === 'sync' ? 'sync' : 'hz',
      rateHz: clampNumber(patch.lfo.rateHz, 0.1, 16),
      syncDivision: LFO_SYNC_DIVISIONS.includes(patch.lfo.syncDivision)
        ? patch.lfo.syncDivision
        : '1/4',
      depth: clampNumber(patch.lfo.depth, 0, 1),
      audioTarget: LFO_AUDIO_TARGETS.includes(patch.lfo.audioTarget)
        ? patch.lfo.audioTarget
        : 'filter',
      visualTarget: LFO_VISUAL_TARGETS.includes(patch.lfo.visualTarget)
        ? patch.lfo.visualTarget
        : 'auto',
    },
    visual: {
      renderMode: SYNTH_RENDER_MODES.includes(patch.visual.renderMode)
        ? patch.visual.renderMode
        : 'orbs',
      hueBase: ((patch.visual.hueBase % 360) + 360) % 360,
      hueSpread: clampNumber(patch.visual.hueSpread, 0, 180),
      scale: clampNumber(patch.visual.scale, 0.5, 2.0),
      trailLength: clampNumber(patch.visual.trailLength, 0, 1),
    },
  }
}
