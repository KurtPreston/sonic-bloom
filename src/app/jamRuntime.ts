import {
  WebAudioBackingEngine,
  WebAudioClock,
  WebAudioDrumEngine,
  WebAudioPianoEngine,
} from '../audio'
import { DashSession, GameSession, type ExperienceMode } from '../game'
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
import {
  LevelPreview,
  SongPlaybackEngine,
  compileSongToChart,
  loadAllDashEligibleSongs,
  type DashEligibleSong,
  type SongProject,
} from '../song'
import { VisualStageState } from '../visual'

// Owns the Wave 1 & Wave 2 audio, input, transport, judgment, and visual state outside React
export class JamRuntime {
  readonly bus = new PerformanceEventBus(100)
  readonly clock = new WebAudioClock()
  readonly drums: WebAudioDrumEngine
  readonly piano: WebAudioPianoEngine
  readonly avSynth: WebAudioAvSynthEngine
  readonly songPlayback: SongPlaybackEngine
  readonly levelPreview: LevelPreview
  readonly backing: WebAudioBackingEngine
  readonly game: GameSession
  readonly dash: DashSession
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
    this.songPlayback = new SongPlaybackEngine({
      clock: this.clock,
      drums: this.drums,
    })
    this.levelPreview = new LevelPreview({ clock: this.clock })
    this.backing = new WebAudioBackingEngine(this.clock)
    this.game = new GameSession({
      clock: this.clock,
      backing: this.backing,
      customBacking: this.songPlayback,
    })
    const eligibleDash = loadAllDashEligibleSongs()
    const initialDashSong =
      eligibleDash.find((song) => song.project.id === 'dash-skyline-hop') ?? eligibleDash[0]
    this.dash = new DashSession({
      clock: this.clock,
      song: initialDashSong,
      callbacks: {
        onAiDrumHit: ({ voice, velocity }) => {
          this.drums.trigger({ voice, velocity })
        },
        onAiMelodyNote: ({ midiNote, velocity, durationSec }) => {
          this.piano.noteOn({ midiNote, velocity })
          const releaseMs = Math.max(80, Math.round(durationSec * 1000))
          window.setTimeout(() => {
            this.piano.noteOff(midiNote)
          }, releaseMs)
        },
      },
    })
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
    this.songPlayback.stopAll()
    this.avSynthVisual.releaseAll(this.avSynth.getPatch())
    this.game.stop()
    this.dash.stop()
    if (this.unsubscribeBus) {
      this.unsubscribeBus()
      this.unsubscribeBus = null
    }
  }

  // Enable computer-keyboard synth keys in Synth Lab / Dash melody, drum keys in Jam / Traversal / Dash drums
  syncInputMode(mode: ExperienceMode): void {
    const isSynth = mode === 'synth'
    const isStudio = mode === 'studio'
    const isPractice = mode === 'practice'
    const isDash = mode === 'dash'

    if (isDash) {
      const roles = this.dash.getRoles()
      // When soloing one role on keyboard, focus keyboard input on that role; when both human, allow synth keys + drum keys
      this.keyboard.setEnabled(roles.drums === 'human')
      this.synthKeyboard.setEnabled(roles.melody === 'human')
    } else {
      this.dash.stop()
      this.keyboard.setEnabled(!isSynth && !isStudio && !isPractice)
      this.synthKeyboard.setEnabled(isSynth)
    }

    if (!isSynth) {
      this.avSynth.releaseAll()
      this.avSynthVisual.releaseAll(this.avSynth.getPatch())
    }
    if (!isStudio) {
      this.songPlayback.stopAudition()
    }
  }

  // Load an eligible Dash song by ID (falling back to the first available Dash song)
  setDashSongById(songId: string): DashEligibleSong | null {
    const eligible = loadAllDashEligibleSongs()
    if (eligible.length === 0) {
      return null
    }
    const matched =
      eligible.find((song) => song.project.id === songId) ??
      eligible.find((song) => song.project.id === 'dash-skyline-hop') ??
      eligible[0]
    this.dash.setSong(matched)
    return matched
  }

  // Compile a Studio SongProject and load it into Traversal mode for immediate playtesting
  loadStudioProjectIntoTraversal(project: SongProject): void {
    this.songPlayback.stopAudition()
    this.songPlayback.setProject(project)
    const chart = compileSongToChart(project)
    this.game.setCustomTraversalSong(chart)
    this.game.setMode('traversal')
    this.syncInputMode('traversal')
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
      this.songPlayback.unlock(),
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
      if (this.game.getMode() === 'dash') {
        this.dash.handlePerformanceEvent(event)
      }
      return
    }

    if (event.kind !== 'note-on' || !event.voice) {
      return
    }
    this.drums.trigger({ voice: event.voice, velocity: event.velocity })
    this.stage.handleEvent(event)
    if (this.game.getMode() === 'dash') {
      this.dash.handlePerformanceEvent(event)
    } else {
      this.game.handlePerformanceEvent(event)
    }
  }
}
