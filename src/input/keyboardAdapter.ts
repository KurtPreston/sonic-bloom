import {
  DRUM_VOICES,
  type AudioClock,
  type DrumVoice,
  type PerformanceEventBus,
} from '../music-core'

export type KeyboardCodeMap = Record<string, DrumVoice>

export interface KeyboardDrumAdapterOptions {
  readonly bus: PerformanceEventBus
  readonly clock: AudioClock
  readonly keyMap?: KeyboardCodeMap
}

// Build default ergonomic computer-keyboard drum bindings from DRUM_VOICES metadata
export function createDefaultKeyboardMap(): KeyboardCodeMap {
  const map: KeyboardCodeMap = {}
  for (const info of DRUM_VOICES) {
    for (const code of info.defaultKeyCodes) {
      map[code] = info.voice
    }
  }
  return map
}

// Computer keyboard adapter for zero-hardware testing and simultaneous multi-key hits
export class KeyboardDrumAdapter {
  private readonly bus: PerformanceEventBus
  private readonly clock: AudioClock
  private readonly keyMap: KeyboardCodeMap
  private readonly onKeyDownBound: (event: KeyboardEvent) => void
  private attachedTarget: Window | null = null
  private enabled = true

  constructor({ bus, clock, keyMap }: KeyboardDrumAdapterOptions) {
    this.bus = bus
    this.clock = clock
    this.keyMap = keyMap ?? createDefaultKeyboardMap()
    this.onKeyDownBound = (event) => {
      this.handleKeyDown(event)
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
  }

  attach(target: Window = window): void {
    if (this.attachedTarget === target) {
      return
    }
    this.detach()
    this.attachedTarget = target
    target.addEventListener('keydown', this.onKeyDownBound)
  }

  detach(): void {
    if (this.attachedTarget) {
      this.attachedTarget.removeEventListener('keydown', this.onKeyDownBound)
      this.attachedTarget = null
    }
  }

  handleKeyDown(event: Pick<KeyboardEvent, 'code' | 'repeat' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey' | 'timeStamp' | 'target' | 'preventDefault'>): void {
    // Ignore when disabled, auto-repeat, modifier shortcuts, or typing inside form controls
    if (!this.enabled || event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }

    const target = event.target as { tagName?: string } | null
    const tag = target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return
    }

    const voice = this.keyMap[event.code]
    if (!voice) {
      return
    }

    // Prevent Space from scrolling or clicking focused buttons while jamming
    if (event.code === 'Space') {
      event.preventDefault()
    }

    const receivedAtMs = performance.now()
    const realTimeMs = event.timeStamp > 0 ? event.timeStamp : receivedAtMs
    const velocity = event.shiftKey ? 0.42 : 0.86

    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-on',
      instrument: 'drums',
      voice,
      velocity,
      source: 'keyboard',
      deviceName: 'Keyboard',
      realTimeMs,
      audioTimeSec: this.clock.realTimeToAudioTime(realTimeMs),
      receivedAtMs,
    })
  }
}
