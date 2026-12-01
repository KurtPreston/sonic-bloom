export type DrumVoice =
  | 'kick'
  | 'snare'
  | 'hihat-closed'
  | 'hihat-open'
  | 'tom-high'
  | 'tom-mid'
  | 'tom-low'
  | 'crash'
  | 'ride'

export interface DrumVoiceInfo {
  readonly voice: DrumVoice
  readonly label: string
  readonly shortLabel: string
  readonly defaultMidiNotes: readonly number[]
  readonly defaultKeyCodes: readonly string[]
  readonly color: string
}

// Ordered drum voice metadata used across input mapping, audio synthesis, visuals, and UI
export const DRUM_VOICES: readonly DrumVoiceInfo[] = [
  {
    voice: 'kick',
    label: 'Kick',
    shortLabel: 'KICK',
    defaultMidiNotes: [35, 36],
    defaultKeyCodes: ['Space', 'KeyB'],
    color: '#ff6b4a',
  },
  {
    voice: 'snare',
    label: 'Snare',
    shortLabel: 'SNARE',
    defaultMidiNotes: [38, 40],
    defaultKeyCodes: ['KeyF', 'KeyJ'],
    color: '#ffd166',
  },
  {
    voice: 'hihat-closed',
    label: 'Closed Hi-Hat',
    shortLabel: 'HH-C',
    defaultMidiNotes: [42, 44],
    defaultKeyCodes: ['KeyD', 'KeyK'],
    color: '#5ce1e6',
  },
  {
    voice: 'hihat-open',
    label: 'Open Hi-Hat',
    shortLabel: 'HH-O',
    defaultMidiNotes: [46],
    defaultKeyCodes: ['KeyE', 'KeyI'],
    color: '#80ffdb',
  },
  {
    voice: 'tom-high',
    label: 'High Tom',
    shortLabel: 'TOM-H',
    defaultMidiNotes: [48, 50],
    defaultKeyCodes: ['KeyR', 'KeyU'],
    color: '#a78bfa',
  },
  {
    voice: 'tom-mid',
    label: 'Mid Tom',
    shortLabel: 'TOM-M',
    defaultMidiNotes: [45, 47],
    defaultKeyCodes: ['KeyT', 'KeyY'],
    color: '#c084fc',
  },
  {
    voice: 'tom-low',
    label: 'Floor Tom',
    shortLabel: 'TOM-L',
    defaultMidiNotes: [41, 43],
    defaultKeyCodes: ['KeyG', 'KeyH'],
    color: '#e879f9',
  },
  {
    voice: 'crash',
    label: 'Crash',
    shortLabel: 'CRASH',
    defaultMidiNotes: [49, 57],
    defaultKeyCodes: ['KeyQ', 'KeyO'],
    color: '#fbbf24',
  },
  {
    voice: 'ride',
    label: 'Ride',
    shortLabel: 'RIDE',
    defaultMidiNotes: [51, 59],
    defaultKeyCodes: ['KeyW', 'KeyP'],
    color: '#38bdf8',
  },
] as const

export const DRUM_VOICE_BY_ID: Readonly<Record<DrumVoice, DrumVoiceInfo>> =
  Object.fromEntries(DRUM_VOICES.map((info) => [info.voice, info])) as Record<
    DrumVoice,
    DrumVoiceInfo
  >

export type InputSource = 'midi' | 'keyboard' | 'pointer' | 'replay'

export type InstrumentKind = 'drums' | 'piano'

export type PerformanceEventKind = 'note-on' | 'note-off' | 'sustain'

export interface PerformanceEvent {
  readonly id: number
  readonly kind: PerformanceEventKind
  readonly instrument?: InstrumentKind
  readonly voice?: DrumVoice
  readonly midiNote?: number
  readonly midiChannel?: number
  readonly velocity: number
  readonly sustainPressed?: boolean
  readonly source: InputSource
  readonly deviceId?: string
  readonly deviceName?: string
  readonly realTimeMs: number
  readonly audioTimeSec: number
  readonly receivedAtMs: number
}

export type PerformanceEventListener = (event: PerformanceEvent) => void

// Lightweight pub/sub bus with an optional ring buffer for replay and latency diagnostics
export class PerformanceEventBus {
  private listeners = new Set<PerformanceEventListener>()
  private history: PerformanceEvent[] = []
  private readonly maxHistory: number
  private nextEventId = 1

  constructor(maxHistory = 200) {
    this.maxHistory = maxHistory
  }

  allocateId(): number {
    const id = this.nextEventId
    this.nextEventId += 1
    return id
  }

  subscribe(listener: PerformanceEventListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(event: PerformanceEvent): void {
    // Keep bounded history so diagnostics never leak memory during long jam sessions
    this.history.push(event)
    if (this.history.length > this.maxHistory) {
      this.history.shift()
    }

    for (const listener of this.listeners) {
      listener(event)
    }
  }

  getHistory(): readonly PerformanceEvent[] {
    return this.history
  }

  clearHistory(): void {
    this.history = []
  }
}
