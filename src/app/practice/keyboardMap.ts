// Two-row piano layout: bottom letter row = white keys, top row = black keys
const KEY_SEMITONE_OFFSETS: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
}

export const MIN_KEYBOARD_OCTAVE = 1
export const MAX_KEYBOARD_OCTAVE = 6
export const DEFAULT_KEYBOARD_OCTAVE = 4
export const OCTAVE_DOWN_CODE = 'KeyZ'
export const OCTAVE_UP_CODE = 'KeyX'

export function clampKeyboardOctave(octave: number): number {
  return Math.max(MIN_KEYBOARD_OCTAVE, Math.min(MAX_KEYBOARD_OCTAVE, Math.round(octave)))
}

// MIDI note for a KeyboardEvent.code at the given base octave (C4 = 60), or null when unmapped
export function keyCodeToMidi(code: string, octave: number): number | null {
  const offset = KEY_SEMITONE_OFFSETS[code]
  if (offset === undefined) {
    return null
  }
  const midi = (clampKeyboardOctave(octave) + 1) * 12 + offset
  return midi <= 127 ? midi : null
}

// Octave change requested by a key code (-1 / +1), or 0 when the key is not an octave key
export function octaveShiftForCode(code: string): -1 | 0 | 1 {
  if (code === OCTAVE_DOWN_CODE) {
    return -1
  }
  return code === OCTAVE_UP_CODE ? 1 : 0
}
