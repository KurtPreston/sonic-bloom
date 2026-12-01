import type { DrumVoice, HarmonyChord } from '../music-core'
import { midiNoteToFrequency } from './pianoEngine'
import type { WebAudioClock } from './webAudioClock'

export interface ScheduleChordParams {
  readonly chord: HarmonyChord
  readonly startTimeSec: number
  readonly durationSec: number
}

export interface ScheduleClickParams {
  readonly timeSec: number
  readonly accented: boolean
}

export interface ScheduleBossCueParams {
  readonly voice: DrumVoice
  readonly timeSec: number
}

// Schedules automated chord pads, metronome clicks, and boss telegraph cues on the Web Audio clock
export class WebAudioBackingEngine {
  private readonly clock: WebAudioClock
  private masterGain: GainNode | null = null
  private chordsEnabled = true
  private clickEnabled = true
  private activeNodes: AudioScheduledSourceNode[] = []

  constructor(clock: WebAudioClock) {
    this.clock = clock
  }

  setChordsEnabled(enabled: boolean): void {
    this.chordsEnabled = enabled
  }

  isChordsEnabled(): boolean {
    return this.chordsEnabled
  }

  setClickEnabled(enabled: boolean): void {
    this.clickEnabled = enabled
  }

  isClickEnabled(): boolean {
    return this.clickEnabled
  }

  async unlock(): Promise<void> {
    const context = await this.clock.ensureRunning()
    this.ensureGraph(context)
  }

  // Schedule a warm ambient synth pad for a harmony chord on the Web Audio clock
  scheduleChord({
    chord,
    startTimeSec,
    durationSec,
  }: ScheduleChordParams): void {
    if (!this.chordsEnabled) {
      return
    }
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    this.ensureGraph(context)
    const dest = this.masterGain
    if (!dest) {
      return
    }

    const start = Math.max(context.currentTime, startTimeSec)
    const end = start + Math.max(0.2, durationSec)

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(920, start)
    filter.frequency.exponentialRampToValueAtTime(520, end)

    const chordGain = context.createGain()
    chordGain.gain.setValueAtTime(0.001, start)
    chordGain.gain.linearRampToValueAtTime(0.16, start + 0.08)
    chordGain.gain.setValueAtTime(0.14, Math.max(start + 0.1, end - 0.18))
    chordGain.gain.exponentialRampToValueAtTime(0.0008, end)

    filter.connect(chordGain)
    chordGain.connect(dest)

    for (const midiNote of chord.midiNotes) {
      const osc = context.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(midiNoteToFrequency(midiNote), start)
      osc.connect(filter)
      osc.start(start)
      osc.stop(end + 0.02)
      this.trackNode(osc)
    }
  }

  // Schedule a crisp woodblock-like metronome pulse
  scheduleClick({ timeSec, accented }: ScheduleClickParams): void {
    if (!this.clickEnabled) {
      return
    }
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    this.ensureGraph(context)
    const dest = this.masterGain
    if (!dest) {
      return
    }

    const start = Math.max(context.currentTime, timeSec)
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(accented ? 1280 : 880, start)
    gain.gain.setValueAtTime(accented ? 0.14 : 0.08, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.035)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(start)
    osc.stop(start + 0.04)
    this.trackNode(osc)
  }

  // Schedule a distinct resonant telegraph cue for Boss Echo call patterns
  scheduleBossCue({ voice, timeSec }: ScheduleBossCueParams): void {
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    this.ensureGraph(context)
    const dest = this.masterGain
    if (!dest) {
      return
    }

    const start = Math.max(context.currentTime, timeSec)
    const osc = context.createOscillator()
    const gain = context.createGain()

    // Distinct pitch and waveform per drum voice so the player can recognize the boss call by ear
    const freqMap: Record<DrumVoice, { startHz: number; endHz: number; type: OscillatorType }> = {
      kick: { startHz: 150, endHz: 52, type: 'sine' },
      snare: { startHz: 340, endHz: 185, type: 'sawtooth' },
      'hihat-closed': { startHz: 1800, endHz: 1200, type: 'square' },
      'hihat-open': { startHz: 1500, endHz: 950, type: 'square' },
      'tom-high': { startHz: 280, endHz: 190, type: 'triangle' },
      'tom-mid': { startHz: 215, endHz: 140, type: 'triangle' },
      'tom-low': { startHz: 160, endHz: 95, type: 'triangle' },
      crash: { startHz: 980, endHz: 420, type: 'sawtooth' },
      ride: { startHz: 1320, endHz: 880, type: 'triangle' },
    }
    const profile = freqMap[voice]

    osc.type = profile.type
    osc.frequency.setValueAtTime(profile.startHz, start)
    osc.frequency.exponentialRampToValueAtTime(profile.endHz, start + 0.12)

    gain.gain.setValueAtTime(voice === 'hihat-closed' ? 0.1 : 0.22, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(start)
    osc.stop(start + 0.18)
    this.trackNode(osc)
  }

  // Stop all currently scheduled backing audio on transport stop or restart
  stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.stop()
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = []
  }

  private trackNode(node: AudioScheduledSourceNode): void {
    this.activeNodes.push(node)
    node.onended = () => {
      const idx = this.activeNodes.indexOf(node)
      if (idx >= 0) {
        this.activeNodes.splice(idx, 1)
      }
    }
  }

  private ensureGraph(context: AudioContext): void {
    if (this.masterGain) {
      return
    }
    const masterGain = context.createGain()
    masterGain.gain.setValueAtTime(0.75, context.currentTime)
    masterGain.connect(context.destination)
    this.masterGain = masterGain
  }
}
