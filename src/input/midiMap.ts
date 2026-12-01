import { DRUM_VOICES, type DrumVoice, type InstrumentKind } from '../music-core'

export type MidiNoteMap = Record<number, DrumVoice>

export type MidiDeviceRole = 'auto' | 'drums' | 'piano' | 'ignore'

const DRUM_DEVICE_NAME_PATTERN = /drum|kit|td-|dtx|alesis|spd|pad|perc/i

export interface InferInstrumentParams {
  readonly role: MidiDeviceRole
  readonly deviceName: string
  readonly channel: number
}

// Resolve whether an incoming MIDI message belongs to drums, piano, or should be ignored
export function inferInstrumentForMidi({
  role,
  deviceName,
  channel,
}: InferInstrumentParams): InstrumentKind | null {
  if (role === 'ignore') {
    return null
  }
  if (role === 'drums' || role === 'piano') {
    return role
  }

  // Channel 10 is the General MIDI percussion convention; also match common e-drum device names
  if (channel === 10 || DRUM_DEVICE_NAME_PATTERN.test(deviceName)) {
    return 'drums'
  }
  return 'piano'
}

export type ParsedMidiMessage =
  | {
      readonly kind: 'note-on'
      readonly channel: number
      readonly note: number
      readonly velocity: number
    }
  | {
      readonly kind: 'note-off'
      readonly channel: number
      readonly note: number
      readonly velocity: number
    }
  | {
      readonly kind: 'control-change'
      readonly channel: number
      readonly controller: number
      readonly value: number
    }
  | {
      readonly kind: 'other'
      readonly status: number
    }

// Build the default General MIDI percussion note-to-voice map
export function createDefaultMidiNoteMap(): MidiNoteMap {
  const map: MidiNoteMap = {}
  for (const info of DRUM_VOICES) {
    for (const note of info.defaultMidiNotes) {
      map[note] = info.voice
    }
  }
  return map
}

// Parse raw Web MIDI bytes into a structured note or control-change message
export function parseMidiMessage(data: Uint8Array): ParsedMidiMessage {
  if (data.length < 2) {
    return { kind: 'other', status: data[0] ?? 0 }
  }

  const status = data[0]
  const messageType = status & 0xf0
  const channel = (status & 0x0f) + 1
  const data1 = data[1] ?? 0
  const data2 = data[2] ?? 0

  if (messageType === 0x90) {
    // MIDI convention treats Note On with velocity 0 as Note Off
    if (data2 === 0) {
      return { kind: 'note-off', channel, note: data1, velocity: 0 }
    }
    return { kind: 'note-on', channel, note: data1, velocity: data2 }
  }

  if (messageType === 0x80) {
    return { kind: 'note-off', channel, note: data1, velocity: data2 }
  }

  if (messageType === 0xb0) {
    return { kind: 'control-change', channel, controller: data1, value: data2 }
  }

  return { kind: 'other', status }
}

export interface ResolveDrumVoiceParams {
  readonly note: number
  readonly noteMap: Readonly<MidiNoteMap>
  readonly hiHatPedalCc4: number | null
}

// Resolve a MIDI note to a drum voice, applying hi-hat CC4 pedal openness when observed
export function resolveDrumVoice({
  note,
  noteMap,
  hiHatPedalCc4,
}: ResolveDrumVoiceParams): DrumVoice | undefined {
  const mapped = noteMap[note]
  if (!mapped) {
    return undefined
  }

  // Some e-drum kits send one hi-hat note and express openness via CC4 (higher = more closed)
  if (
    hiHatPedalCc4 !== null &&
    (mapped === 'hihat-closed' || mapped === 'hihat-open')
  ) {
    return hiHatPedalCc4 >= 90 ? 'hihat-closed' : 'hihat-open'
  }

  return mapped
}

// Return sorted MIDI note numbers currently mapped to a given drum voice
export function getNotesForVoice(
  noteMap: Readonly<MidiNoteMap>,
  voice: DrumVoice,
): number[] {
  const notes: number[] = []
  for (const [noteKey, mappedVoice] of Object.entries(noteMap)) {
    if (mappedVoice === voice) {
      notes.push(Number(noteKey))
    }
  }
  return notes.sort((a, b) => a - b)
}

// Assign a MIDI note to a drum voice, returning a new immutable map
export function assignMidiNote(
  noteMap: Readonly<MidiNoteMap>,
  note: number,
  voice: DrumVoice,
): MidiNoteMap {
  return {
    ...noteMap,
    [note]: voice,
  }
}

// Format a MIDI note number (0-127) with its pitch name, e.g. "36 (C2)"
export function formatMidiNote(note: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const octave = Math.floor(note / 12) - 1
  const name = names[note % 12] ?? '?'
  return `${note} (${name}${octave})`
}
