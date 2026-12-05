import { normalizeVelocity, type DrumVoice } from '../music-core'
import type { WebAudioClock } from './webAudioClock'

export interface TriggerDrumParams {
  readonly voice: DrumVoice
  readonly velocity: number
  readonly atTimeSec?: number
}

// Optional sample bank so custom WAV/OGG samples can override synthesized voices later
export class DrumSampleBank {
  private buffers = new Map<DrumVoice, AudioBuffer>()

  setBuffer(voice: DrumVoice, buffer: AudioBuffer): void {
    this.buffers.set(voice, buffer)
  }

  getBuffer(voice: DrumVoice): AudioBuffer | undefined {
    return this.buffers.get(voice)
  }

  async loadUrl(
    context: AudioContext,
    voice: DrumVoice,
    url: string,
  ): Promise<void> {
    const response = await fetch(url)
    const arrayBuffer = await response.arrayBuffer()
    const decoded = await context.decodeAudioData(arrayBuffer)
    this.buffers.set(voice, decoded)
  }

  clear(): void {
    this.buffers.clear()
  }
}

interface SynthParams {
  readonly context: AudioContext
  readonly dest: AudioNode
  readonly velocity: number
  readonly now: number
}

interface TomSynthParams extends SynthParams {
  readonly startHz: number
  readonly endHz: number
}

interface HiHatSynthParams extends SynthParams {
  readonly isOpen: boolean
}

// Low-latency Web Audio drum synthesizer with optional sample playback and hi-hat choking
export class WebAudioDrumEngine {
  private readonly clock: WebAudioClock
  private readonly sampleBank: DrumSampleBank
  private masterGain: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private openHiHatGain: GainNode | null = null
  private muted = false

  constructor(clock: WebAudioClock, sampleBank = new DrumSampleBank()) {
    this.clock = clock
    this.sampleBank = sampleBank
  }

  getSampleBank(): DrumSampleBank {
    return this.sampleBank
  }

  isMuted(): boolean {
    return this.muted
  }

  setMuted(muted: boolean): void {
    this.muted = muted
  }

  // Initialize audio graph and pre-compute noise buffer on user gesture
  async unlock(): Promise<void> {
    const context = await this.clock.ensureRunning()
    this.ensureGraph(context)
  }

  // Trigger an immediate or scheduled drum sound on the Web Audio thread
  trigger({ voice, velocity, atTimeSec }: TriggerDrumParams): void {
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

    const vel = Math.max(0.08, normalizeVelocity(velocity))
    const now = atTimeSec !== undefined ? Math.max(context.currentTime, atTimeSec) : context.currentTime

    // Prefer loaded sample buffer if available for this voice
    const sample = this.sampleBank.getBuffer(voice)
    if (sample) {
      this.playSample({ context, dest, sample, velocity: vel, now })
      return
    }

    const synthParams: SynthParams = { context, dest, velocity: vel, now }
    switch (voice) {
      case 'kick':
        this.synthKick(synthParams)
        break
      case 'snare':
        this.synthSnare(synthParams)
        break
      case 'hihat-closed':
        this.synthHiHat({ ...synthParams, isOpen: false })
        break
      case 'hihat-open':
        this.synthHiHat({ ...synthParams, isOpen: true })
        break
      case 'tom-high':
        this.synthTom({ ...synthParams, startHz: 230, endHz: 145 })
        break
      case 'tom-mid':
        this.synthTom({ ...synthParams, startHz: 165, endHz: 98 })
        break
      case 'tom-low':
        this.synthTom({ ...synthParams, startHz: 118, endHz: 62 })
        break
      case 'crash':
        this.synthCrash(synthParams)
        break
      case 'ride':
        this.synthRide(synthParams)
        break
    }
  }

  private ensureGraph(context: AudioContext): void {
    if (this.masterGain && this.noiseBuffer) {
      return
    }

    // Soft compressor prevents clipping when multiple drums hit simultaneously
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.setValueAtTime(-10, context.currentTime)
    compressor.knee.setValueAtTime(12, context.currentTime)
    compressor.ratio.setValueAtTime(6, context.currentTime)
    compressor.attack.setValueAtTime(0.002, context.currentTime)
    compressor.release.setValueAtTime(0.08, context.currentTime)

    const masterGain = context.createGain()
    masterGain.gain.setValueAtTime(0.9, context.currentTime)
    masterGain.connect(compressor)
    compressor.connect(context.destination)
    this.masterGain = masterGain

    // Pre-generate 2 seconds of white noise once so snare/cymbal hits allocate no arrays
    const length = Math.floor(context.sampleRate * 2)
    const buffer = context.createBuffer(1, length, context.sampleRate)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1
    }
    this.noiseBuffer = buffer
  }

  private playSample({
    context,
    dest,
    sample,
    velocity,
    now,
  }: {
    context: AudioContext
    dest: AudioNode
    sample: AudioBuffer
    velocity: number
    now: number
  }): void {
    const source = context.createBufferSource()
    source.buffer = sample
    const gain = context.createGain()
    gain.gain.setValueAtTime(velocity, now)
    source.connect(gain)
    gain.connect(dest)
    source.start(now)
  }

  private synthKick({ context, dest, velocity, now }: SynthParams): void {
    // Low sine pitch drop gives punchy sub-bass body
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(140 + velocity * 35, now)
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.085)

    gain.gain.setValueAtTime(velocity * 1.1, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(now)
    osc.stop(now + 0.29)

    // Brief beater click adds attack clarity on harder hits
    const clickOsc = context.createOscillator()
    const clickGain = context.createGain()
    clickOsc.type = 'triangle'
    clickOsc.frequency.setValueAtTime(850, now)
    clickOsc.frequency.exponentialRampToValueAtTime(120, now + 0.018)
    clickGain.gain.setValueAtTime(velocity * 0.35, now)
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022)
    clickOsc.connect(clickGain)
    clickGain.connect(dest)
    clickOsc.start(now)
    clickOsc.stop(now + 0.025)
  }

  private synthSnare({ context, dest, velocity, now }: SynthParams): void {
    // Snare wire burst via band-passed noise
    if (this.noiseBuffer) {
      const noise = context.createBufferSource()
      noise.buffer = this.noiseBuffer
      const filter = context.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.setValueAtTime(1200 + velocity * 600, now)

      const noiseGain = context.createGain()
      noiseGain.gain.setValueAtTime(velocity * 0.72, now)
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)

      noise.connect(filter)
      filter.connect(noiseGain)
      noiseGain.connect(dest)
      noise.start(now)
      noise.stop(now + 0.18)
    }

    // Drum shell tonal crack
    const body = context.createOscillator()
    const bodyGain = context.createGain()
    body.type = 'triangle'
    body.frequency.setValueAtTime(210, now)
    body.frequency.exponentialRampToValueAtTime(135, now + 0.06)

    bodyGain.gain.setValueAtTime(velocity * 0.55, now)
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)

    body.connect(bodyGain)
    bodyGain.connect(dest)
    body.start(now)
    body.stop(now + 0.12)
  }

  private synthHiHat({
    context,
    dest,
    velocity,
    now,
    isOpen,
  }: HiHatSynthParams): void {
    // Choke any ringing open hi-hat when a closed hi-hat lands
    if (!isOpen && this.openHiHatGain) {
      this.openHiHatGain.gain.cancelScheduledValues(now)
      this.openHiHatGain.gain.setValueAtTime(0.001, now + 0.015)
      this.openHiHatGain = null
    }

    if (!this.noiseBuffer) {
      return
    }

    const noise = context.createBufferSource()
    noise.buffer = this.noiseBuffer

    const highpass = context.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.setValueAtTime(6500, now)

    const bandpass = context.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(9800, now)
    bandpass.Q.setValueAtTime(1.2, now)

    const decay = isOpen ? 0.38 : 0.055
    const gain = context.createGain()
    gain.gain.setValueAtTime(velocity * (isOpen ? 0.44 : 0.36), now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + decay)

    noise.connect(highpass)
    highpass.connect(bandpass)
    bandpass.connect(gain)
    gain.connect(dest)
    noise.start(now)
    noise.stop(now + decay + 0.02)

    if (isOpen) {
      this.openHiHatGain = gain
    }
  }

  private synthTom({
    context,
    dest,
    velocity,
    now,
    startHz,
    endHz,
  }: TomSynthParams): void {
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(startHz, now)
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.14)

    gain.gain.setValueAtTime(velocity * 0.85, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(now)
    osc.stop(now + 0.3)
  }

  private synthCrash({ context, dest, velocity, now }: SynthParams): void {
    if (!this.noiseBuffer) {
      return
    }

    const noise = context.createBufferSource()
    noise.buffer = this.noiseBuffer

    const filter = context.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(3400, now)

    const gain = context.createGain()
    gain.gain.setValueAtTime(velocity * 0.55, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    noise.start(now)
    noise.stop(now + 1.1)
  }

  private synthRide({ context, dest, velocity, now }: SynthParams): void {
    // Metallic bell ping + airy shimmer tail
    const ping = context.createOscillator()
    const pingGain = context.createGain()
    ping.type = 'triangle'
    ping.frequency.setValueAtTime(2950, now)
    pingGain.gain.setValueAtTime(velocity * 0.22, now)
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
    ping.connect(pingGain)
    pingGain.connect(dest)
    ping.start(now)
    ping.stop(now + 0.34)

    if (this.noiseBuffer) {
      const wash = context.createBufferSource()
      wash.buffer = this.noiseBuffer
      const filter = context.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(7600, now)
      filter.Q.setValueAtTime(2.0, now)

      const washGain = context.createGain()
      washGain.gain.setValueAtTime(velocity * 0.25, now)
      washGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55)

      wash.connect(filter)
      filter.connect(washGain)
      washGain.connect(dest)
      wash.start(now)
      wash.stop(now + 0.58)
    }
  }
}
