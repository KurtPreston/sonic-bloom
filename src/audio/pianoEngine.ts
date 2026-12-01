import { normalizeVelocity } from '../music-core'
import type { WebAudioClock } from './webAudioClock'

interface ActivePianoVoice {
  readonly oscFundamental: OscillatorNode
  readonly oscHarmonic: OscillatorNode
  readonly envGain: GainNode
  readonly filter: BiquadFilterNode
  keyHeld: boolean
}

export interface PianoNoteOnParams {
  readonly midiNote: number
  readonly velocity: number
}

// Convert a 7-bit MIDI note number (A4 = 69 -> 440 Hz) to frequency in Hz
export function midiNoteToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12)
}

// Polyphonic, velocity-sensitive Web Audio piano synthesizer with CC64 sustain support
export class WebAudioPianoEngine {
  private readonly clock: WebAudioClock
  private masterGain: GainNode | null = null
  private activeVoices = new Map<number, ActivePianoVoice>()
  private sustainDown = false
  private muted = false

  constructor(clock: WebAudioClock) {
    this.clock = clock
  }

  isMuted(): boolean {
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.releaseAll()
    }
  }

  async unlock(): Promise<void> {
    const context = await this.clock.ensureRunning()
    this.ensureGraph(context)
  }

  // Trigger a velocity-sensitive polyphonic piano note
  noteOn({ midiNote, velocity }: PianoNoteOnParams): void {
    if (this.muted) {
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

    // Re-striking the same key replaces its previous voice cleanly
    const existing = this.activeVoices.get(midiNote)
    if (existing) {
      this.stopVoice(existing, context.currentTime, 0.025)
      this.activeVoices.delete(midiNote)
    }

    const now = context.currentTime
    const vel = Math.max(0.08, normalizeVelocity(velocity))
    const freq = midiNoteToFrequency(midiNote)

    // Warm fundamental + gentle second harmonic shaped by a velocity-linked low-pass filter
    const oscFundamental = context.createOscillator()
    oscFundamental.type = 'triangle'
    oscFundamental.frequency.setValueAtTime(freq, now)

    const oscHarmonic = context.createOscillator()
    oscHarmonic.type = 'sine'
    oscHarmonic.frequency.setValueAtTime(freq * 2, now)

    const harmonicGain = context.createGain()
    harmonicGain.gain.setValueAtTime(0.18 + vel * 0.24, now)

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    const peakCutoff = Math.min(10000, freq * (2.2 + vel * 6.5))
    const sustainCutoff = Math.min(4500, freq * (1.5 + vel * 2.2))
    filter.frequency.setValueAtTime(peakCutoff, now)
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, sustainCutoff),
      now + 0.35,
    )

    // Percussive piano attack with natural decay into a gentle sustain tail
    const envGain = context.createGain()
    const peakGain = 0.06 + vel * 0.28
    envGain.gain.setValueAtTime(0.0008, now)
    envGain.gain.linearRampToValueAtTime(peakGain, now + 0.008)
    envGain.gain.exponentialRampToValueAtTime(
      Math.max(0.001, peakGain * 0.38),
      now + 0.65,
    )
    envGain.gain.exponentialRampToValueAtTime(0.0008, now + 4.2)

    oscFundamental.connect(filter)
    oscHarmonic.connect(harmonicGain)
    harmonicGain.connect(filter)
    filter.connect(envGain)
    envGain.connect(dest)

    oscFundamental.start(now)
    oscHarmonic.start(now)

    this.activeVoices.set(midiNote, {
      oscFundamental,
      oscHarmonic,
      envGain,
      filter,
      keyHeld: true,
    })
  }

  // Release a note immediately unless the sustain pedal (CC64) is currently held
  noteOff(midiNote: number): void {
    const voice = this.activeVoices.get(midiNote)
    if (!voice) {
      return
    }

    voice.keyHeld = false
    if (this.sustainDown) {
      return
    }

    const context = this.clock.getContext()
    if (context) {
      this.stopVoice(voice, context.currentTime, 0.14)
    }
    this.activeVoices.delete(midiNote)
  }

  // Update sustain pedal state and release any notes whose keys are already lifted
  setSustain(pressed: boolean): void {
    this.sustainDown = pressed
    if (pressed) {
      return
    }

    const context = this.clock.getContext()
    if (!context) {
      this.activeVoices.clear()
      return
    }

    const now = context.currentTime
    for (const [note, voice] of this.activeVoices.entries()) {
      if (!voice.keyHeld) {
        this.stopVoice(voice, now, 0.18)
        this.activeVoices.delete(note)
      }
    }
  }

  releaseAll(): void {
    const context = this.clock.getContext()
    const now = context ? context.currentTime : 0
    for (const voice of this.activeVoices.values()) {
      if (context) {
        this.stopVoice(voice, now, 0.05)
      }
    }
    this.activeVoices.clear()
  }

  private ensureGraph(context: AudioContext): void {
    if (this.masterGain) {
      return
    }

    // Soft compressor keeps dense chords clean and balanced against drums
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.setValueAtTime(-12, context.currentTime)
    compressor.knee.setValueAtTime(14, context.currentTime)
    compressor.ratio.setValueAtTime(5, context.currentTime)
    compressor.attack.setValueAtTime(0.003, context.currentTime)
    compressor.release.setValueAtTime(0.1, context.currentTime)

    const masterGain = context.createGain()
    masterGain.gain.setValueAtTime(0.85, context.currentTime)
    masterGain.connect(compressor)
    compressor.connect(context.destination)
    this.masterGain = masterGain
  }

  private stopVoice(
    voice: ActivePianoVoice,
    now: number,
    releaseSec: number,
  ): void {
    voice.envGain.gain.cancelScheduledValues(now)
    voice.envGain.gain.setTargetAtTime(0.0005, now, releaseSec / 4)
    const stopAt = now + releaseSec + 0.02
    try {
      voice.oscFundamental.stop(stopAt)
      voice.oscHarmonic.stop(stopAt)
    } catch {
      // Ignore already-stopped oscillators
    }
  }
}
