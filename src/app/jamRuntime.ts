import {
  WebAudioBackingEngine,
  WebAudioClock,
  WebAudioDrumEngine,
  WebAudioPianoEngine,
} from '../audio'
import { GameSession } from '../game'
import { KeyboardDrumAdapter, WebMidiAdapter } from '../input'
import {
  PerformanceEventBus,
  type DrumVoice,
  type PerformanceEvent,
} from '../music-core'
import { VisualStageState } from '../visual'

// Owns the Wave 1 & Wave 2 audio, input, transport, judgment, and visual state outside React
export class JamRuntime {
  readonly bus = new PerformanceEventBus(100)
  readonly clock = new WebAudioClock()
  readonly drums: WebAudioDrumEngine
  readonly piano: WebAudioPianoEngine
  readonly backing: WebAudioBackingEngine
  readonly game: GameSession
  readonly midi: WebMidiAdapter
  readonly keyboard: KeyboardDrumAdapter
  readonly stage = new VisualStageState()
  private unsubscribeBus: (() => void) | null = null

  constructor() {
    this.drums = new WebAudioDrumEngine(this.clock)
    this.piano = new WebAudioPianoEngine(this.clock)
    this.backing = new WebAudioBackingEngine(this.clock)
    this.game = new GameSession({ clock: this.clock, backing: this.backing })
    this.midi = new WebMidiAdapter({ bus: this.bus, clock: this.clock })
    this.keyboard = new KeyboardDrumAdapter({ bus: this.bus, clock: this.clock })
  }

  // Idempotent attach so React StrictMode mount/unmount/remount cycles stay wired
  start(): void {
    this.keyboard.attach(window)
    if (!this.unsubscribeBus) {
      this.unsubscribeBus = this.bus.subscribe((event) => {
        this.handleEvent(event)
      })
    }
  }

  stop(): void {
    this.keyboard.detach()
    this.piano.releaseAll()
    this.game.stop()
    if (this.unsubscribeBus) {
      this.unsubscribeBus()
      this.unsubscribeBus = null
    }
  }

  async unlockAudio(): Promise<void> {
    await Promise.all([
      this.drums.unlock(),
      this.piano.unlock(),
      this.backing.unlock(),
    ])
  }

  // Trigger a drum hit from an on-screen pad or test button
  triggerPad(voice: DrumVoice, velocity = 0.88): void {
    const nowMs = performance.now()
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-on',
      instrument: 'drums',
      voice,
      velocity,
      source: 'pointer',
      deviceName: 'Pad',
      realTimeMs: nowMs,
      audioTimeSec: this.clock.realTimeToAudioTime(nowMs),
      receivedAtMs: nowMs,
    })
  }

  // Trigger a piano key press from an on-screen test key
  triggerPianoNoteOn(midiNote: number, velocity = 0.82): void {
    const nowMs = performance.now()
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-on',
      instrument: 'piano',
      midiNote,
      velocity,
      source: 'pointer',
      deviceName: 'Keys',
      realTimeMs: nowMs,
      audioTimeSec: this.clock.realTimeToAudioTime(nowMs),
      receivedAtMs: nowMs,
    })
  }

  // Release a piano key pressed on screen
  triggerPianoNoteOff(midiNote: number): void {
    const nowMs = performance.now()
    this.bus.emit({
      id: this.bus.allocateId(),
      kind: 'note-off',
      instrument: 'piano',
      midiNote,
      velocity: 0,
      source: 'pointer',
      deviceName: 'Keys',
      realTimeMs: nowMs,
      audioTimeSec: this.clock.realTimeToAudioTime(nowMs),
      receivedAtMs: nowMs,
    })
  }

  dispose(): void {
    this.stop()
    this.midi.disconnect()
    void this.clock.dispose()
  }

  private handleEvent(event: PerformanceEvent): void {
    if (event.instrument === 'piano') {
      if (event.kind === 'sustain') {
        this.piano.setSustain(Boolean(event.sustainPressed))
      } else if (event.kind === 'note-on' && event.midiNote !== undefined) {
        this.piano.noteOn({
          midiNote: event.midiNote,
          velocity: event.velocity,
        })
      } else if (event.kind === 'note-off' && event.midiNote !== undefined) {
        this.piano.noteOff(event.midiNote)
      }
      this.stage.handleEvent(event)
      return
    }

    if (event.kind !== 'note-on' || !event.voice) {
      return
    }
    this.drums.trigger({ voice: event.voice, velocity: event.velocity })
    this.stage.handleEvent(event)
    this.game.handlePerformanceEvent(event)
  }
}
