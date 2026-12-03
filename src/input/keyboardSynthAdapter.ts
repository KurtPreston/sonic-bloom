import type { AudioClock, PerformanceEventBus } from '../music-core'

// Chromatic piano layout on a QWERTY keyboard (relative semitones from base C)
const KEY_SEMITONE_OFFSETS: Readonly<Record<string, number>> = {
  KeyA: 0, // C
  KeyW: 1, // C#
  KeyS: 2, // D
  KeyE: 3, // D#
  KeyD: 4, // E
  KeyF: 5, // F
  KeyT: 6, // F#
  KeyG: 7, // G
  KeyY: 8, // G#
  KeyH: 9, // A
  KeyU: 10, // A#
  KeyJ: 11, // B
  KeyK: 12, // C+1
  KeyO: 13, // C#+1
  KeyL: 14, // D+1
  KeyP: 15, // D#+1
  Semicolon: 16, // E+1
}

export interface KeyboardSynthAdapterOptions {
  readonly bus: PerformanceEventBus
  readonly clock: AudioClock
  readonly initialOctave?: number
}

// Polyphonic computer-keyboard synth adapter (A-K chromatic keys, Z/X octave, Space sustain)
export class KeyboardSynthAdapter {
  private readonly bus: PerformanceEventBus
  private readonly clock: AudioClock
  private enabled = false
  private baseOctave: number
  private heldKeys = new Map<string, number>()
  private attachedTarget: Window | null = null
  private readonly onKeyDownBound: (event: KeyboardEvent) => void
  private readonly onKeyUpBound: (event: KeyboardEvent) => void

  constructor({ bus, clock, initialOctave = 4 }: KeyboardSynthAdapterOptions) {
    this.bus = bus
    this.clock = clock
    this.baseOctave = Math.max(2, Math.min(6, initialOctave))
    this.onKeyDownBound = (event) => {
      this.handleKeyDown(event)
    }
    this.onKeyUpBound = (event) => {
      this.handleKeyUp(event)
    }
  }

  getOctave(): number {
    return this.baseOctave
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return
    }
    this.enabled = enabled
    if (!enabled) {
      this.releaseAllHeld()
    }
  }

  attach(target: Window = window): void {
    if (this.attachedTarget === target) {
      return
    }
    this.detach()
    this.attachedTarget = target
    target.addEventListener('keydown', this.onKeyDownBound)
    target.addEventListener('keyup', this.onKeyUpBound)
  }

  detach(): void {
    this.releaseAllHeld()
    if (this.attachedTarget) {
      this.attachedTarget.removeEventListener('keydown', this.onKeyDownBound)
      this.attachedTarget.removeEventListener('keyup', this.onKeyUpBound)
      this.attachedTarget = null
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.enabled || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }
    const target = event.target as { tagName?: string } | null
    const tag = target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return
    }

    if (event.code === 'KeyZ') {
      this.baseOctave = Math.max(2, this.baseOctave - 1)
      return
    } else if (event.code === 'KeyX') {
      this.baseOctave = Math.min(6, this.baseOctave + 1)
      return
    } else if (event.code === 'Space') {
      event.preventDefault()
      this.emitSustain(true, event.timeStamp)
      return
    }

    const semitone = KEY_SEMITONE_OFFSETS[event.code]
    if (semitone === undefined || this.heldKeys.has(event.code)) {
      return
    }

    const midiNote = (this.baseOctave + 1) * 12 + semitone
    this.heldKeys.set(event.code, midiNote)
    const receivedAtMs = performance.now()
    const realTimeMs = event.timeStamp > 0 ? event.timeStamp : receivedAtMs
    const velocity = event.shiftKey ? 0.45 : 0.84

    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-on',
      instrument: 'piano',
      midiNote,
      velocity,
      source: 'keyboard',
      deviceName: 'Synth Keys',
      realTimeMs,
      audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
      receivedAtMs,
    })
  }

  private handleKeyUp(event: KeyboardEvent): void {
    if (!this.enabled) {
      return
    }
    if (event.code === 'Space') {
      this.emitSustain(false, event.timeStamp)
      return
    }
    const midiNote = this.heldKeys.get(event.code)
    if (midiNote === undefined) {
      return
    }
    this.heldKeys.delete(event.code)
    const receivedAtMs = performance.now()
    const realTimeMs = event.timeStamp > 0 ? event.timeStamp : receivedAtMs
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-off',
      instrument: 'piano',
      midiNote,
      velocity: 0,
      source: 'keyboard',
      deviceName: 'Synth Keys',
      realTimeMs,
      audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
      receivedAtMs,
    })
  }

  private releaseAllHeld(): void {
    const nowMs = performance.now()
    for (const midiNote of this.heldKeys.values()) {
      this.bus.emit({
        id: this.bus.allocateId(),
        kind: 'note-off',
        instrument: 'piano',
        midiNote,
        velocity: 0,
        source: 'keyboard',
        deviceName: 'Synth Keys',
        realTimeMs: nowMs,
        audioTimeSec: this.clock.realTimeToAudioTime(nowMs),
        receivedAtMs: nowMs,
      })
    }
    this.heldKeys.clear()
  }

  private emitSustain(pressed: boolean, timeStamp: number): void {
    const receivedAtMs = performance.now()
    const realTimeMs = timeStamp > 0 ? timeStamp : receivedAtMs
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'sustain',
      instrument: 'piano',
      velocity: pressed ? 1 : 0,
      sustainPressed: pressed,
      source: 'keyboard',
      deviceName: 'Synth Keys',
      realTimeMs,
      audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
      receivedAtMs,
    })
  }
}
