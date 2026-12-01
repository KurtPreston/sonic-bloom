import {
  midiVelocityToNormalized,
  type AudioClock,
  type DrumVoice,
  type PerformanceEventBus,
} from '../music-core'
import {
  assignMidiNote,
  createDefaultMidiNoteMap,
  parseMidiMessage,
  resolveDrumVoice,
  type MidiNoteMap,
} from './midiMap'

export interface MidiDeviceInfo {
  readonly id: string
  readonly name: string
  readonly manufacturer: string
  readonly state: string
}

export type MidiAdapterStatus =
  | 'unsupported'
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'denied'
  | 'error'

export interface MidiAdapterState {
  readonly status: MidiAdapterStatus
  readonly errorMessage: string | null
  readonly devices: readonly MidiDeviceInfo[]
  readonly selectedDeviceId: string
  readonly noteMap: Readonly<MidiNoteMap>
  readonly learnTarget: DrumVoice | null
  readonly hiHatPedalCc4: number | null
}

export interface WebMidiAdapterOptions {
  readonly bus: PerformanceEventBus
  readonly clock: AudioClock
  readonly initialNoteMap?: MidiNoteMap
}

type StateListener = (state: MidiAdapterState) => void

const HI_HAT_PEDAL_CC = 4

// Web MIDI input adapter supporting hot-plugging, configurable maps, MIDI Learn, and CC4 hi-hat
export class WebMidiAdapter {
  private readonly bus: PerformanceEventBus
  private readonly clock: AudioClock
  private access: MIDIAccess | null = null
  private attachedInputs = new Map<string, MIDIInput>()
  private listeners = new Set<StateListener>()
  private state: MidiAdapterState

  constructor({ bus, clock, initialNoteMap }: WebMidiAdapterOptions) {
    this.bus = bus
    this.clock = clock
    const supported =
      typeof navigator !== 'undefined' &&
      typeof navigator.requestMIDIAccess === 'function'

    this.state = {
      status: supported ? 'idle' : 'unsupported',
      errorMessage: supported
        ? null
        : 'Web MIDI is not available in this browser. Use Chrome, Edge, or Brave on macOS.',
      devices: [],
      selectedDeviceId: 'all',
      noteMap: initialNoteMap ?? createDefaultMidiNoteMap(),
      learnTarget: null,
      hiHatPedalCc4: null,
    }
  }

  getState(): MidiAdapterState {
    return this.state
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  // Request browser MIDI permission and attach listeners to all available inputs
  async connect(): Promise<void> {
    if (this.state.status === 'unsupported') {
      return
    }

    this.updateState({ status: 'requesting', errorMessage: null })

    try {
      const access = await navigator.requestMIDIAccess({ sysex: false })
      this.access = access
      access.onstatechange = () => {
        this.syncInputs()
      }
      this.syncInputs()
      this.updateState({ status: 'ready', errorMessage: null })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to access MIDI devices.'
      const denied = message.toLowerCase().includes('denied')
      this.updateState({
        status: denied ? 'denied' : 'error',
        errorMessage: message,
      })
    }
  }

  disconnect(): void {
    for (const input of this.attachedInputs.values()) {
      input.onmidimessage = null
    }
    this.attachedInputs.clear()
    if (this.access) {
      this.access.onstatechange = null
      this.access = null
    }
    if (this.state.status !== 'unsupported') {
      this.updateState({ status: 'idle', devices: [], hiHatPedalCc4: null })
    }
  }

  setSelectedDeviceId(deviceId: string): void {
    this.updateState({ selectedDeviceId: deviceId })
  }

  startMidiLearn(voice: DrumVoice | null): void {
    this.updateState({ learnTarget: voice })
  }

  setNoteMapping(note: number, voice: DrumVoice): void {
    this.updateState({
      noteMap: assignMidiNote(this.state.noteMap, note, voice),
    })
  }

  resetNoteMap(): void {
    this.updateState({
      noteMap: createDefaultMidiNoteMap(),
      learnTarget: null,
    })
  }

  // Reconcile connected MIDIInput ports after initial connect or USB hot-plug
  private syncInputs(): void {
    if (!this.access) {
      return
    }

    const devices: MidiDeviceInfo[] = []
    const activeIds = new Set<string>()

    for (const input of this.access.inputs.values()) {
      activeIds.add(input.id)
      devices.push({
        id: input.id,
        name: input.name || 'Unnamed MIDI Device',
        manufacturer: input.manufacturer || '',
        state: input.state,
      })

      if (!this.attachedInputs.has(input.id)) {
        input.onmidimessage = (event) => {
          this.handleMidiMessage(input, event)
        }
        this.attachedInputs.set(input.id, input)
      }
    }

    for (const [id, input] of this.attachedInputs.entries()) {
      if (!activeIds.has(id)) {
        input.onmidimessage = null
        this.attachedInputs.delete(id)
      }
    }

    const selectedStillPresent =
      this.state.selectedDeviceId === 'all' ||
      activeIds.has(this.state.selectedDeviceId)

    this.updateState({
      devices,
      selectedDeviceId: selectedStillPresent ? this.state.selectedDeviceId : 'all',
    })
  }

  // Handle a raw MIDI message from an attached device and emit normalized events
  private handleMidiMessage(input: MIDIInput, event: MIDIMessageEvent): void {
    if (
      this.state.selectedDeviceId !== 'all' &&
      this.state.selectedDeviceId !== input.id
    ) {
      return
    }

    const data = event.data
    if (!data) {
      return
    }

    const parsed = parseMidiMessage(data)
    const receivedAtMs = performance.now()
    const realTimeMs = event.timeStamp > 0 ? event.timeStamp : receivedAtMs

    if (parsed.kind === 'control-change' && parsed.controller === HI_HAT_PEDAL_CC) {
      this.updateState({ hiHatPedalCc4: parsed.value })
      return
    }

    if (parsed.kind !== 'note-on' && parsed.kind !== 'note-off') {
      return
    }

    // Intercept the next Note On when MIDI Learn is active for a pad
    let noteMap = this.state.noteMap
    if (parsed.kind === 'note-on' && this.state.learnTarget) {
      noteMap = assignMidiNote(noteMap, parsed.note, this.state.learnTarget)
      this.updateState({ noteMap, learnTarget: null })
    }

    const voice = resolveDrumVoice({
      note: parsed.note,
      noteMap,
      hiHatPedalCc4: this.state.hiHatPedalCc4,
    })

    this.bus.emit({
      id: this.bus.allocateId(),
      kind: parsed.kind,
      voice,
      midiNote: parsed.note,
      velocity: midiVelocityToNormalized(parsed.velocity),
      source: 'midi',
      deviceId: input.id,
      deviceName: input.name || 'MIDI Device',
      realTimeMs,
      audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
      receivedAtMs,
    })
  }

  private updateState(patch: Partial<MidiAdapterState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }
}
