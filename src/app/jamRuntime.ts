import {
  WebAudioBackingEngine,
  WebAudioClock,
  WebAudioDrumEngine,
  WebAudioPianoEngine,
} from '../audio'
import { GameSession, type ExperienceMode } from '../game'
import {
  KeyboardDrumAdapter,
  KeyboardSynthAdapter,
  WebMidiAdapter,
} from '../input'
import {
  PerformanceEventBus,
  type DrumVoice,
  type PerformanceEvent,
} from '../music-core'
import {
  AvSynthVisualState,
  DEFAULT_AV_SYNTH_PRESETS,
  WebAudioAvSynthEngine,
  type AvSynthPatch,
} from '../synth'
import { VisualStageState } from '../visual'

// Owns the Wave 1 & Wave 2 audio, input, transport, judgment, and visual state outside React
export class JamRuntime {
  readonly bus = new PerformanceEventBus(100)
  readonly clock = new WebAudioClock()
  readonly drums: WebAudioDrumEngine
  readonly piano: WebAudioPianoEngine
  readonly avSynth: WebAudioAvSynthEngine
  readonly backing: WebAudioBackingEngine
  readonly game: GameSession
  readonly midi: WebMidiAdapter
  readonly keyboard: KeyboardDrumAdapter
  readonly synthKeyboard: KeyboardSynthAdapter
  readonly stage = new VisualStageState()
  readonly avSynthVisual = new AvSynthVisualState()
  private unsubscribeBus: (() => void) | null = null

  constructor() {
    this.drums = new WebAudioDrumEngine(this.clock)
    this.piano = new WebAudioPianoEngine(this.clock)
    this.avSynth = new WebAudioAvSynthEngine({
      clock: this.clock,
      initialPatch: DEFAULT_AV_SYNTH_PRESETS[0],
    })
    this.backing = new WebAudioBackingEngine(this.clock)
    this.game = new GameSession({ clock: this.clock, backing: this.backing })
    this.midi = new WebMidiAdapter({ bus: this.bus, clock: this.clock })
    this.keyboard = new KeyboardDrumAdapter({ bus: this.bus, clock: this.clock })
    this.synthKeyboard = new KeyboardSynthAdapter({
      bus: this.bus,
      clock: this.clock,
    })
  }

  // Idempotent attach so React StrictMode mount/unmount/remount cycles stay wired
  start(): void {
    this.keyboard.attach(window)
    this.synthKeyboard.attach(window)
    this.syncInputMode(this.game.getMode())
    if (!this.unsubscribeBus) {
      this.unsubscribeBus = this.bus.subscribe((event) => {
        this.handleEvent(event)
      })
    }
  }

  stop(): void {
    this.keyboard.detach()
    this.synthKeyboard.detach()
    this.piano.releaseAll()
    this.avSynth.releaseAll()
    this.avSynthVisual.releaseAll(this.avSynth.getPatch())
    this.game.stop()
    if (this.unsubscribeBus) {
      this.unsubscribeBus()
      this.unsubscribeBus = null
    }
  }

  // Enable computer-keyboard synth keys in Synth Lab and drum keys everywhere else
  syncInputMode(mode: ExperienceMode): void {
    const isSynth = mode === 'synth'
    this.keyboard.setEnabled(!isSynth)
    this.synthKeyboard.setEnabled(isSynth)
    if (!isSynth) {
      this.avSynth.releaseAll()
      this.avSynthVisual.releaseAll(this.avSynth.getPatch())
    }
  }

  setAvSynthPatch(patch: AvSynthPatch): void {
    this.avSynth.setPatch(patch)
  }

  setAvSynthBpm(bpm: number): void {
    this.avSynth.setBpm(bpm)
  }

  async unlockAudio(): Promise<void> {
    await Promise.all([
      this.drums.unlock(),
      this.piano.unlock(),
      this.avSynth.unlock(),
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
      if (this.game.getMode() === 'synth') {
        if (event.kind === 'sustain') {
          this.avSynth.setSustain(Boolean(event.sustainPressed))
        } else if (event.kind === 'note-on' && event.midiNote !== undefined) {
          this.avSynth.noteOn({
            midiNote: event.midiNote,
            velocity: event.velocity,
          })
        } else if (event.kind === 'note-off' && event.midiNote !== undefined) {
          this.avSynth.noteOff(event.midiNote)
        }
        this.avSynthVisual.handleEvent({
          event,
          patch: this.avSynth.getPatch(),
        })
        return
      }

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
