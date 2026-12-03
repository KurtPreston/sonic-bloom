import { clampAvSynthPatch, type AvSynthPatch } from './patch'

const CUSTOM_PRESETS_STORAGE_KEY = 'sonic-bloom:av-synth-presets:v1'

// Curated starter patches showcasing how waveforms, filters, and LFOs shape both sound and visuals
export const DEFAULT_AV_SYNTH_PRESETS: readonly AvSynthPatch[] = [
  {
    id: 'warm-sine-pad',
    name: 'Warm Sine Pad',
    gain: 0.72,
    osc: {
      waveform: 'sine',
      octaveOffset: 0,
      unisonVoices: 2,
      detuneCents: 10,
      subLevel: 0.35,
    },
    filter: {
      type: 'lowpass',
      cutoffHz: 2400,
      resonance: 1.8,
      envAmountHz: 1100,
    },
    env: {
      attackSec: 0.22,
      decaySec: 0.45,
      sustain: 0.72,
      releaseSec: 1.1,
    },
    lfo: {
      enabled: true,
      waveform: 'sine',
      rateMode: 'sync',
      rateHz: 1.2,
      syncDivision: '1/2',
      depth: 0.32,
      audioTarget: 'filter',
      visualTarget: 'auto',
    },
    visual: {
      renderMode: 'orbs',
      hueBase: 205,
      hueSpread: 95,
      scale: 1.15,
      trailLength: 0.65,
    },
  },
  {
    id: 'crystal-triangle-arp',
    name: 'Crystal Triangle Pluck',
    gain: 0.76,
    osc: {
      waveform: 'triangle',
      octaveOffset: 0,
      unisonVoices: 2,
      detuneCents: 7,
      subLevel: 0.1,
    },
    filter: {
      type: 'lowpass',
      cutoffHz: 4200,
      resonance: 4.5,
      envAmountHz: 2600,
    },
    env: {
      attackSec: 0.01,
      decaySec: 0.26,
      sustain: 0.28,
      releaseSec: 0.48,
    },
    lfo: {
      enabled: true,
      waveform: 'triangle',
      rateMode: 'sync',
      rateHz: 4.0,
      syncDivision: '1/8',
      depth: 0.22,
      audioTarget: 'pitch',
      visualTarget: 'auto',
    },
    visual: {
      renderMode: 'ribbons',
      hueBase: 168,
      hueSpread: 115,
      scale: 1.0,
      trailLength: 0.75,
    },
  },
  {
    id: 'saw-horizon-bass',
    name: 'Saw Horizon Bass',
    gain: 0.74,
    osc: {
      waveform: 'sawtooth',
      octaveOffset: -1,
      unisonVoices: 3,
      detuneCents: 18,
      subLevel: 0.65,
    },
    filter: {
      type: 'lowpass',
      cutoffHz: 1250,
      resonance: 6.2,
      envAmountHz: 2200,
    },
    env: {
      attackSec: 0.015,
      decaySec: 0.32,
      sustain: 0.58,
      releaseSec: 0.35,
    },
    lfo: {
      enabled: true,
      waveform: 'sawtooth',
      rateMode: 'sync',
      rateHz: 2.5,
      syncDivision: '1/4',
      depth: 0.48,
      audioTarget: 'filter',
      visualTarget: 'auto',
    },
    visual: {
      renderMode: 'wave',
      hueBase: 335,
      hueSpread: 70,
      scale: 1.25,
      trailLength: 0.55,
    },
  },
  {
    id: 'square-pulse-lead',
    name: 'Square Pulse Lead',
    gain: 0.65,
    osc: {
      waveform: 'square',
      octaveOffset: 0,
      unisonVoices: 2,
      detuneCents: 12,
      subLevel: 0.2,
    },
    filter: {
      type: 'lowpass',
      cutoffHz: 3100,
      resonance: 5.0,
      envAmountHz: 1800,
    },
    env: {
      attackSec: 0.008,
      decaySec: 0.18,
      sustain: 0.64,
      releaseSec: 0.28,
    },
    lfo: {
      enabled: true,
      waveform: 'square',
      rateMode: 'sync',
      rateHz: 6.0,
      syncDivision: '1/8',
      depth: 0.38,
      audioTarget: 'amp',
      visualTarget: 'auto',
    },
    visual: {
      renderMode: 'pillars',
      hueBase: 44,
      hueSpread: 90,
      scale: 1.1,
      trailLength: 0.45,
    },
  },
  {
    id: 'wobble-prism',
    name: 'Wobble Prism',
    gain: 0.72,
    osc: {
      waveform: 'sawtooth',
      octaveOffset: 0,
      unisonVoices: 3,
      detuneCents: 24,
      subLevel: 0.45,
    },
    filter: {
      type: 'bandpass',
      cutoffHz: 1800,
      resonance: 8.5,
      envAmountHz: 1400,
    },
    env: {
      attackSec: 0.04,
      decaySec: 0.4,
      sustain: 0.75,
      releaseSec: 0.65,
    },
    lfo: {
      enabled: true,
      waveform: 'sine',
      rateMode: 'hz',
      rateHz: 3.2,
      syncDivision: '1/4',
      depth: 0.62,
      audioTarget: 'filter',
      visualTarget: 'hue-shift',
    },
    visual: {
      renderMode: 'orbs',
      hueBase: 275,
      hueSpread: 140,
      scale: 1.2,
      trailLength: 0.8,
    },
  },
]

// Load user-saved custom presets from localStorage (returns empty list outside browser)
export function loadCustomPresets(): AvSynthPatch[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item): item is AvSynthPatch => Boolean(item && typeof item === 'object'))
      .map((patch) => clampAvSynthPatch(patch))
  } catch {
    return []
  }
}

// Save or overwrite a custom preset in localStorage and return the updated custom list
export function saveCustomPreset(patch: AvSynthPatch): AvSynthPatch[] {
  const clamped = clampAvSynthPatch(patch)
  const existing = loadCustomPresets()
  const idx = existing.findIndex((p) => p.id === clamped.id)
  const next =
    idx >= 0
      ? existing.map((p, i) => (i === idx ? clamped : p))
      : [...existing, clamped]
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }
  }
  return next
}

// Delete a user-saved custom preset by ID and return the updated list
export function deleteCustomPreset(id: string): AvSynthPatch[] {
  const next = loadCustomPresets().filter((p) => p.id !== id)
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage quota errors
    }
  }
  return next
}
