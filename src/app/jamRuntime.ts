import { WebAudioClock, WebAudioDrumEngine } from '../audio'
import { KeyboardDrumAdapter, WebMidiAdapter } from '../input'
import {
  PerformanceEventBus,
  type DrumVoice,
  type PerformanceEvent,
} from '../music-core'
import { VisualStageState } from '../visual'

// Owns the Wave 1 audio, input, event bus, and visual stage outside React state
export class JamRuntime {
  readonly bus = new PerformanceEventBus(100)
  readonly clock = new WebAudioClock()
  readonly drums: WebAudioDrumEngine
  readonly midi: WebMidiAdapter
  readonly keyboard: KeyboardDrumAdapter
  readonly stage = new VisualStageState()
  private unsubscribeBus: (() => void) | null = null

  constructor() {
    this.drums = new WebAudioDrumEngine(this.clock)
    this.midi = new WebMidiAdapter({ bus: this.bus, clock: this.clock })
    this.keyboard = new KeyboardDrumAdapter({ bus: this.bus, clock: this.clock })

    // Wire normalized performance events directly to immediate audio and visual expression
    this.unsubscribeBus = this.bus.subscribe((event) => {
      this.handleEvent(event)
    })
  }

  start(): void {
    this.keyboard.attach(window)
  }

  async unlockAudio(): Promise<void> {
    await this.drums.unlock()
  }

  // Trigger a drum hit from an on-screen pad or test button
  triggerPad(voice: DrumVoice, velocity = 0.88): void {
    const nowMs = performance.now()
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-on',
      voice,
      velocity,
      source: 'pointer',
      deviceName: 'Pad',
      realTimeMs: nowMs,
      audioTimeSec: this.clock.realTimeToAudioTime(nowMs),
      receivedAtMs: nowMs,
    })
  }

  dispose(): void {
    this.keyboard.detach()
    this.midi.disconnect()
    if (this.unsubscribeBus) {
      this.unsubscribeBus()
      this.unsubscribeBus = null
    }
    void this.clock.dispose()
  }

  private handleEvent(event: PerformanceEvent): void {
    if (event.kind !== 'note-on' || !event.voice) {
      return
    }
    this.drums.trigger({ voice: event.voice, velocity: event.velocity })
    this.stage.handleEvent(event)
  }
}
