import {
  midiVelocityToNormalized,
  type AudioClock,
  type DrumVoice,
  type PerformanceEventBus,
} from '../music-core'
import {
  assignMidiNote,
  createDefaultMidiNoteMap,
  inferInstrumentForMidi,
  parseMidiMessage,
  resolveDrumVoice,
  type MidiDeviceRole,
  type MidiNoteMap,
} from './midiMap'

export interface MidiDeviceInfo {
  readonly id: string
  readonly name: string
  readonly manufacturer: string
  readonly state: string
  readonly role: MidiDeviceRole
}

export type MidiAdapterStatus =
  | 'unsupported'
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'denied'
  | 'error'

export interface RawMidiLogEntry {
  readonly id: number
  readonly deviceName: string
  readonly hex: string
  readonly summary: string
}

export interface MidiAdapterState {
  readonly status: MidiAdapterStatus
  readonly errorMessage: string | null
  readonly devices: readonly MidiDeviceInfo[]
  readonly deviceRoles: Readonly<Record<string, MidiDeviceRole>>
  readonly noteMap: Readonly<MidiNoteMap>
  readonly learnTarget: DrumVoice | null
  readonly hiHatPedalCc4: number | null
  readonly sustainPedalDown: boolean
  readonly rawLog: readonly RawMidiLogEntry[]
  readonly rawMessageCount: number
}

export interface WebMidiAdapterOptions {
  readonly bus: PerformanceEventBus
  readonly clock: AudioClock
  readonly initialNoteMap?: MidiNoteMap
}

type StateListener = (state: MidiAdapterState) => void

const HI_HAT_PEDAL_CC = 4
const SUSTAIN_PEDAL_CC = 64
const MAX_RAW_LOG = 6

function formatMidiHex(data: Uint8Array): string {
  return Array.from(data)
    .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ')
}

// Web MIDI input adapter supporting hot-plugging, configurable maps, MIDI Learn, and CC4 hi-hat
export class WebMidiAdapter {
  private readonly bus: PerformanceEventBus
  private readonly clock: AudioClock
  private access: MIDIAccess | null = null
  private attachedInputs = new Map<string, MIDIInput>()
  private listeners = new Set<StateListener>()
  private state: MidiAdapterState
  private nextRawLogId = 1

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
      deviceRoles: {},
      noteMap: initialNoteMap ?? createDefaultMidiNoteMap(),
      learnTarget: null,
      hiHatPedalCc4: null,
      sustainPedalDown: false,
      rawLog: [],
      rawMessageCount: 0,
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
      this.updateState({
        status: 'idle',
        devices: [],
        hiHatPedalCc4: null,
        sustainPedalDown: false,
      })
    }
  }

  setDeviceRole(deviceId: string, role: MidiDeviceRole): void {
    const deviceRoles = { ...this.state.deviceRoles, [deviceId]: role }
    const devices = this.state.devices.map((device) =>
      device.id === deviceId ? { ...device, role } : device,
    )
    this.updateState({ deviceRoles, devices })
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
      if (input.state === 'disconnected') {
        continue
      }

      activeIds.add(input.id)
      const role = this.state.deviceRoles[input.id] ?? 'auto'
      devices.push({
        id: input.id,
        name: input.name || 'Unnamed MIDI Device',
        manufacturer: input.manufacturer || '',
        state: input.state,
        role,
      })

      if (!this.attachedInputs.has(input.id)) {
        input.onmidimessage = (event) => {
          this.handleMidiMessage(input, event)
        }
        if (typeof input.open === 'function') {
          void input.open()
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

    this.updateState({ devices })
  }

  // Handle a raw MIDI message from an attached device and emit normalized drum or piano events
  private handleMidiMessage(input: MIDIInput, event: MIDIMessageEvent): void {
    const data = event.data
    if (!data) {
      return
    }

    const parsed = parseMidiMessage(data)
    const deviceName = input.name || 'MIDI Device'

    // Record non-realtime MIDI traffic in the live raw monitor (ignore 0xF8 clock / 0xFE active sensing spam)
    const statusByte = data[0] ?? 0
    if (statusByte !== 0xf8 && statusByte !== 0xfe) {
      const summary =
        parsed.kind === 'note-on'
          ? `NoteOn ch${parsed.channel} #${parsed.note} v${parsed.velocity}`
          : parsed.kind === 'note-off'
            ? `NoteOff ch${parsed.channel} #${parsed.note}`
            : parsed.kind === 'control-change'
              ? `CC${parsed.controller} ch${parsed.channel} =${parsed.value}`
              : `Status 0x${statusByte.toString(16).toUpperCase()}`

      const entry: RawMidiLogEntry = {
        id: this.nextRawLogId,
        deviceName,
        hex: formatMidiHex(data),
        summary,
      }
      this.nextRawLogId += 1
      const rawLog = [entry, ...this.state.rawLog].slice(0, MAX_RAW_LOG)
      this.updateState({
        rawLog,
        rawMessageCount: this.state.rawMessageCount + 1,
      })
    }

    if (parsed.kind === 'other') {
      return
    }

    const role = this.state.deviceRoles[input.id] ?? 'auto'
    const instrument = inferInstrumentForMidi({
      role,
      deviceName,
      channel: parsed.channel,
    })

    // Allow MIDI Learn to capture any incoming Note On even if the device was auto-routed to piano
    const receivedAtMs = performance.now()
    const realTimeMs = event.timeStamp > 0 ? event.timeStamp : receivedAtMs

    if (parsed.kind === 'control-change') {
      if (parsed.controller === HI_HAT_PEDAL_CC && instrument === 'drums') {
        this.updateState({ hiHatPedalCc4: parsed.value })
        return
      }
      if (parsed.controller === SUSTAIN_PEDAL_CC && instrument === 'piano') {
        const pressed = parsed.value >= 64
        this.updateState({ sustainPedalDown: pressed })
        this.bus.emit({
          id: this.bus.allocateId(),
          kind: 'sustain',
          instrument: 'piano',
          midiChannel: parsed.channel,
          velocity: 0,
          sustainPressed: pressed,
          source: 'midi',
          deviceId: input.id,
          deviceName,
          realTimeMs,
          audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
          receivedAtMs,
        })
      }
      return
    }

    if (instrument === null) {
      return
    }

    // Intercept the next Note On when MIDI Learn is active for a drum pad
    let noteMap = this.state.noteMap
    let effectiveInstrument = instrument
    if (parsed.kind === 'note-on' && this.state.learnTarget) {
      noteMap = assignMidiNote(noteMap, parsed.note, this.state.learnTarget)
      effectiveInstrument = 'drums'
      this.updateState({ noteMap, learnTarget: null })
    }

    const voice =
      effectiveInstrument === 'drums'
        ? resolveDrumVoice({
            note: parsed.note,
            noteMap,
            hiHatPedalCc4: this.state.hiHatPedalCc4,
          })
        : undefined

    this.bus.emit({
      id: this.bus.allocateId(),
      kind: parsed.kind,
      instrument: effectiveInstrument,
      voice,
      midiNote: parsed.note,
      midiChannel: parsed.channel,
      velocity: midiVelocityToNormalized(parsed.velocity),
      source: 'midi',
      deviceId: input.id,
      deviceName,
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
