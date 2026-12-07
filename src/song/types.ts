import type {
  BossIdentity,
  CrescendoIntensity,
  DrumVoice,
  InstrumentPerformanceClass,
  PhaseGameplayMode,
} from '../music-core'
import type {
  AvSynthPatch,
  LfoAudioTarget,
  LfoRateMode,
  LfoSyncDivision,
  LfoVisualTarget,
  SynthFilterType,
  SynthVisualRenderMode,
  SynthWaveform,
} from '../synth'

export type { InstrumentPerformanceClass, PhaseGameplayMode }

export type SongInstrumentKind = 'synth' | 'drums'

export type SongInstrumentRole = 'player' | 'backing'

export interface SongInstrument {
  readonly id: string
  readonly name: string
  readonly kind: SongInstrumentKind
  readonly performanceClass?: InstrumentPerformanceClass
  readonly role: SongInstrumentRole
  readonly muted: boolean
  readonly solo: boolean
  readonly color: string
  readonly patch?: AvSynthPatch
}

export type PhaseKind = 'platformer' | 'call-response'

export interface PhaseCastMember {
  readonly instrumentId: string
  readonly role: 'player' | 'ambient'
  readonly modeRole?: string
}

export interface PhaseCasting {
  readonly mode?: PhaseGameplayMode
  readonly members: readonly PhaseCastMember[]
}

export interface PhaseBlock {
  readonly id: string
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly title: string
  readonly group?: string
  readonly kind: PhaseKind
  readonly intensity: CrescendoIntensity
  readonly passThreshold: number
  readonly boss?: BossIdentity
  readonly casting?: PhaseCasting
}

export interface ChordBlock {
  readonly id: string
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly symbol: string
  readonly rootMidi: number
  readonly intervals: readonly number[]
  readonly color: string
}

export interface DrumGridNote {
  readonly id: string
  readonly beat: number
  readonly voice: DrumVoice
  readonly velocity: number
  readonly accent?: boolean
}

export interface DrumGridClip {
  readonly id: string
  readonly name: string
  readonly kind: 'drum-grid'
  readonly lengthMeasures: number
  readonly color: string
  readonly notes: readonly DrumGridNote[]
}

export interface ArpeggiatorNote {
  readonly id: string
  readonly beat: number
  readonly durationBeats: number
  // 0 = root, 1 = 3rd, 2 = 5th, 3 = 7th (wraps upward/downward by octaves)
  readonly degree: number
  readonly octaveOffset: number
  readonly velocity: number
  readonly part?: string
}

export interface ArpeggiatorClip {
  readonly id: string
  readonly name: string
  readonly kind: 'arpeggiator'
  readonly lengthMeasures: number
  readonly color: string
  readonly notes: readonly ArpeggiatorNote[]
}

export interface PianoRollNote {
  readonly id: string
  readonly beat: number
  readonly durationBeats: number
  readonly midiNote: number
  readonly velocity: number
  readonly part?: string
}

export interface PianoRollClip {
  readonly id: string
  readonly name: string
  readonly kind: 'piano-roll'
  readonly lengthMeasures: number
  readonly color: string
  readonly notes: readonly PianoRollNote[]
}

export interface AvSynthPatchOverride {
  readonly gain?: number
  readonly osc?: {
    readonly waveform?: SynthWaveform
    readonly octaveOffset?: number
    readonly unisonVoices?: 1 | 2 | 3
    readonly detuneCents?: number
    readonly subLevel?: number
  }
  readonly filter?: {
    readonly type?: SynthFilterType
    readonly cutoffHz?: number
    readonly resonance?: number
    readonly envAmountHz?: number
  }
  readonly env?: {
    readonly attackSec?: number
    readonly decaySec?: number
    readonly sustain?: number
    readonly releaseSec?: number
  }
  readonly lfo?: {
    readonly enabled?: boolean
    readonly waveform?: SynthWaveform
    readonly rateMode?: LfoRateMode
    readonly rateHz?: number
    readonly syncDivision?: LfoSyncDivision
    readonly depth?: number
    readonly audioTarget?: LfoAudioTarget
    readonly visualTarget?: LfoVisualTarget
  }
  readonly visual?: {
    readonly renderMode?: SynthVisualRenderMode
    readonly hueBase?: number
    readonly hueSpread?: number
    readonly scale?: number
    readonly trailLength?: number
  }
}

export interface ControllerClip {
  readonly id: string
  readonly name: string
  readonly kind: 'controller'
  readonly lengthMeasures: number
  readonly color: string
  readonly rampBeats: number
  readonly override: AvSynthPatchOverride
}

export type SequencerClip = DrumGridClip | ArpeggiatorClip | PianoRollClip

export type SongClip = SequencerClip | ControllerClip

export interface ClipPlacement {
  readonly id: string
  readonly clipId: string
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly transposeSemitones?: number
}

export interface ControllerPlacement {
  readonly id: string
  readonly clipId: string
  readonly startMeasure: number
  readonly lengthMeasures: number
}

export interface InstrumentTrack {
  readonly instrumentId: string
  readonly sequencerClips: readonly ClipPlacement[]
  readonly controllerClips: readonly ControllerPlacement[]
}

export type KeyTonic =
  | 'C'
  | 'Db'
  | 'D'
  | 'Eb'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'Ab'
  | 'A'
  | 'Bb'
  | 'B'

export type MusicalMode =
  | 'major'
  | 'minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'locrian'
  | 'harmonic-minor'
  | 'melodic-minor'

export interface SongKey {
  readonly tonic: KeyTonic
  readonly mode: MusicalMode
}

export interface SongProject {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly bpm: number
  readonly key?: SongKey
  readonly beatsPerMeasure: number
  readonly totalMeasures: number
  readonly instruments: readonly SongInstrument[]
  readonly clips: readonly SongClip[]
  readonly phaseLane: readonly PhaseBlock[]
  readonly chordLane: readonly ChordBlock[]
  readonly tracks: readonly InstrumentTrack[]
}
