import { describe, expect, it, vi } from 'vitest'
import {
  PerformanceEventBus,
  type AudioClock,
  type PerformanceEvent,
} from '../music-core'
import {
  KeyboardDrumAdapter,
  assignMidiNote,
  createDefaultMidiNoteMap,
  formatMidiNote,
  getNotesForVoice,
  inferInstrumentForMidi,
  parseMidiMessage,
  resolveDrumVoice,
} from './index'

function createStubClock(): AudioClock {
  return {
    now: () => ({
      audioTimeSec: 1.0,
      realTimeMs: 1000,
      baseLatencySec: 0.005,
      outputLatencySec: 0.01,
      calibrationOffsetMs: 0,
    }),
    realTimeToAudioTime: (realTimeMs) => realTimeMs / 1000,
    getCalibrationOffsetMs: () => 0,
    setCalibrationOffsetMs: () => {},
    getState: () => 'running',
  }
}

describe('MIDI message parsing and drum mapping', () => {
  it('parses Note On, Note On velocity 0 as Note Off, Note Off, and CC messages', () => {
    expect(parseMidiMessage(new Uint8Array([0x99, 36, 110]))).toEqual({
      kind: 'note-on',
      channel: 10,
      note: 36,
      velocity: 110,
    })

    expect(parseMidiMessage(new Uint8Array([0x99, 36, 0]))).toEqual({
      kind: 'note-off',
      channel: 10,
      note: 36,
      velocity: 0,
    })

    expect(parseMidiMessage(new Uint8Array([0x89, 38, 64]))).toEqual({
      kind: 'note-off',
      channel: 10,
      note: 38,
      velocity: 64,
    })

    expect(parseMidiMessage(new Uint8Array([0xb9, 4, 120]))).toEqual({
      kind: 'control-change',
      channel: 10,
      controller: 4,
      value: 120,
    })
  })

  it('resolves default GM notes and applies hi-hat CC4 pedal openness when observed', () => {
    const map = createDefaultMidiNoteMap()

    expect(
      resolveDrumVoice({ note: 36, noteMap: map, hiHatPedalCc4: null }),
    ).toBe('kick')
    expect(
      resolveDrumVoice({ note: 46, noteMap: map, hiHatPedalCc4: null }),
    ).toBe('hihat-open')
    expect(
      resolveDrumVoice({ note: 46, noteMap: map, hiHatPedalCc4: 110 }),
    ).toBe('hihat-closed')
    expect(
      resolveDrumVoice({ note: 42, noteMap: map, hiHatPedalCc4: 20 }),
    ).toBe('hihat-open')
    expect(
      resolveDrumVoice({ note: 99, noteMap: map, hiHatPedalCc4: null }),
    ).toBeUndefined()
  })

  it('updates mappings immutably and formats MIDI note labels', () => {
    const base = createDefaultMidiNoteMap()
    const updated = assignMidiNote(base, 60, 'snare')

    expect(base[60]).toBeUndefined()
    expect(updated[60]).toBe('snare')
    expect(getNotesForVoice(updated, 'snare')).toContain(60)
    expect(formatMidiNote(36)).toBe('36 (C2)')
  })

  it('infers drums vs piano from explicit device roles, MIDI channel 10, or device names', () => {
    expect(
      inferInstrumentForMidi({
        role: 'auto',
        deviceName: 'Keystation 61',
        channel: 1,
      }),
    ).toBe('piano')

    expect(
      inferInstrumentForMidi({
        role: 'auto',
        deviceName: 'USB MIDI',
        channel: 10,
      }),
    ).toBe('drums')

    expect(
      inferInstrumentForMidi({
        role: 'auto',
        deviceName: 'Roland TD-17',
        channel: 1,
      }),
    ).toBe('drums')

    expect(
      inferInstrumentForMidi({
        role: 'piano',
        deviceName: 'Roland TD-17',
        channel: 10,
      }),
    ).toBe('piano')

    expect(
      inferInstrumentForMidi({
        role: 'ignore',
        deviceName: 'Keystation 61',
        channel: 1,
      }),
    ).toBeNull()
  })
})

describe('KeyboardDrumAdapter', () => {
  it('emits normalized events for mapped keys, supports ghost velocity, and ignores repeats', () => {
    const bus = new PerformanceEventBus()
    const received: PerformanceEvent[] = []
    bus.subscribe((event) => {
      received.push(event)
    })

    const adapter = new KeyboardDrumAdapter({
      bus,
      clock: createStubClock(),
    })

    const preventDefault = vi.fn()
    adapter.handleKeyDown({
      code: 'Space',
      repeat: false,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      timeStamp: 250,
      target: null,
      preventDefault,
    })
    adapter.handleKeyDown({
      code: 'KeyF',
      repeat: false,
      shiftKey: true,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      timeStamp: 250,
      target: null,
      preventDefault,
    })
    adapter.handleKeyDown({
      code: 'Space',
      repeat: true,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      timeStamp: 260,
      target: null,
      preventDefault,
    })

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(received).toHaveLength(2)
    expect(received[0]?.voice).toBe('kick')
    expect(received[0]?.velocity).toBeGreaterThan(0.8)
    expect(received[1]?.voice).toBe('snare')
    expect(received[1]?.velocity).toBeLessThan(0.5)
  })
})
