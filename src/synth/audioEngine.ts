import { midiNoteToFrequency, type WebAudioClock } from '../audio'
import { normalizeVelocity } from '../music-core'
import { computeLfoFrequencyHz } from './modulation'
import { clampAvSynthPatch, clampNumber, type AvSynthPatch } from './patch'
import { DEFAULT_AV_SYNTH_PRESETS } from './presets'

interface ActiveSynthVoice {
  readonly midiNote: number
  readonly oscillators: OscillatorNode[]
  readonly subOsc: OscillatorNode
  readonly subGain: GainNode
  readonly filter: BiquadFilterNode
  readonly envGain: GainNode
  readonly lfoAmpGain: GainNode
  readonly lfoOsc: OscillatorNode
  readonly lfoPitchGain: GainNode
  readonly lfoFilterGain: GainNode
  readonly lfoAmpModGain: GainNode
  readonly startTimeSec: number
  readonly attackSec: number
  readonly decaySec: number
  readonly peakGain: number
  readonly sustainGain: number
  keyHeld: boolean
}

const ENV_MIN_GAIN = 0.0008
const ENV_RELEASE_END_GAIN = 0.0006

// Compute the scheduled ADSR amp envelope level at any timestamp without reading live AudioParam.value
function computeEnvelopeGainAtTime({
  startTimeSec,
  attackSec,
  decaySec,
  peakGain,
  sustainGain,
  timeSec,
}: {
  readonly startTimeSec: number
  readonly attackSec: number
  readonly decaySec: number
  readonly peakGain: number
  readonly sustainGain: number
  readonly timeSec: number
}): number {
  if (timeSec <= startTimeSec) {
    return ENV_MIN_GAIN
  }
  const attackEnd = startTimeSec + attackSec
  if (timeSec <= attackEnd) {
    const progress = (timeSec - startTimeSec) / attackSec
    return Math.max(ENV_MIN_GAIN, ENV_MIN_GAIN + (peakGain - ENV_MIN_GAIN) * progress)
  }
  const decayEnd = attackEnd + decaySec
  if (timeSec <= decayEnd) {
    const progress = (timeSec - attackEnd) / decaySec
    return Math.max(ENV_MIN_GAIN, peakGain * Math.pow(sustainGain / peakGain, progress))
  }
  return sustainGain
}

export interface AvSynthNoteOnParams {
  readonly midiNote: number
  readonly velocity: number
}

export interface AvSynthScheduleNoteParams {
  readonly midiNote: number
  readonly velocity: number
  readonly startTimeSec: number
  readonly durationSec: number
}

// Compute symmetric detune offsets in cents for 1..3 unison voices
function unisonDetuneOffsets(unisonVoices: 1 | 2 | 3, detuneCents: number): number[] {
  if (unisonVoices === 1) {
    return [0]
  } else if (unisonVoices === 2) {
    return [-detuneCents * 0.5, detuneCents * 0.5]
  }
  return [-detuneCents, 0, detuneCents]
}

// Polyphonic Web Audio synthesizer with live parameter updates and scheduled playback support
export class WebAudioAvSynthEngine {
  private readonly clock: WebAudioClock
  private patch: AvSynthPatch
  private bpm = 84
  private masterGain: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private activeVoices = new Map<number, ActiveSynthVoice>()
  private scheduledNodes: AudioScheduledSourceNode[] = []
  private sustainDown = false
  private muted = false

  constructor({
    clock,
    initialPatch,
  }: {
    readonly clock: WebAudioClock
    readonly initialPatch?: AvSynthPatch
  }) {
    this.clock = clock
    this.patch = clampAvSynthPatch(initialPatch ?? DEFAULT_AV_SYNTH_PRESETS[0])
  }

  getPatch(): AvSynthPatch {
    return this.patch
  }

  // Update patch and apply sonic changes immediately to any currently held voices
  setPatch(nextPatch: AvSynthPatch): void {
    this.patch = clampAvSynthPatch(nextPatch)
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    const now = context.currentTime
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.patch.gain * 0.36, now, 0.015)
    }
    for (const voice of this.activeVoices.values()) {
      this.applyPatchToVoice({ voice, context, now })
    }
  }

  setBpm(bpm: number): void {
    this.bpm = clampNumber(bpm, 30, 240)
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    const now = context.currentTime
    const lfoHz = computeLfoFrequencyHz({ lfo: this.patch.lfo, bpm: this.bpm })
    for (const voice of this.activeVoices.values()) {
      voice.lfoOsc.frequency.setTargetAtTime(lfoHz, now, 0.015)
    }
  }

  getBpm(): number {
    return this.bpm
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.releaseAll()
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  async unlock(): Promise<void> {
    const context = await this.clock.ensureRunning()
    this.ensureGraph(context)
  }

  // Read live time-domain audio waveform samples for the Synth Lab oscilloscope badge
  getWaveformSamples(target: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyser) {
      return false
    }
    this.analyser.getFloatTimeDomainData(target)
    return true
  }

  // Trigger a live polyphonic synth voice using the active AvSynthPatch
  noteOn({ midiNote, velocity }: AvSynthNoteOnParams): void {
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

    // Re-striking the same pitch replaces the previous voice cleanly
    const existing = this.activeVoices.get(midiNote)
    if (existing) {
      this.stopVoice({ voice: existing, now: context.currentTime, releaseSec: 0.02 })
      this.activeVoices.delete(midiNote)
    }

    const now = context.currentTime
    const vel = Math.max(0.08, normalizeVelocity(velocity))
    const voice = this.buildVoice({
      context,
      dest,
      midiNote,
      velocity: vel,
      startTimeSec: now,
    })
    this.activeVoices.set(midiNote, voice)
  }

  // Release a held note (or keep ringing while sustain pedal is held)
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
    if (!context) {
      return
    }
    this.stopVoice({
      voice,
      now: context.currentTime,
      releaseSec: this.patch.env.releaseSec,
    })
    this.activeVoices.delete(midiNote)
  }

  // Update sustain pedal state (MIDI CC64 or Spacebar in Synth Lab)
  setSustain(pressed: boolean): void {
    this.sustainDown = pressed
    if (pressed) {
      return
    }
    const context = this.clock.getContext()
    if (!context) {
      return
    }
    const now = context.currentTime
    for (const [midiNote, voice] of this.activeVoices.entries()) {
      if (!voice.keyHeld) {
        this.stopVoice({ voice, now, releaseSec: this.patch.env.releaseSec })
        this.activeVoices.delete(midiNote)
      }
    }
  }

  // Release all active and scheduled voices cleanly
  releaseAll(): void {
    const context = this.clock.getContext()
    const now = context?.currentTime ?? 0
    for (const voice of this.activeVoices.values()) {
      this.stopVoice({ voice, now, releaseSec: 0.04 })
    }
    this.activeVoices.clear()
    this.sustainDown = false

    for (const node of this.scheduledNodes) {
      try {
        node.stop()
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.scheduledNodes = []
  }

  // Schedule a finite-duration note on the Web Audio clock for future song/lane playback
  scheduleNote({
    midiNote,
    velocity,
    startTimeSec,
    durationSec,
  }: AvSynthScheduleNoteParams): void {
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

    const start = Math.max(context.currentTime, startTimeSec)
    const dur = Math.max(0.04, durationSec)
    const vel = Math.max(0.08, normalizeVelocity(velocity))
    const voice = this.buildVoice({
      context,
      dest,
      midiNote,
      velocity: vel,
      startTimeSec: start,
    })
    const releaseStart = start + dur
    this.stopVoice({
      voice,
      now: releaseStart,
      releaseSec: this.patch.env.releaseSec,
      scheduledFuture: true,
    })
    for (const osc of voice.oscillators) {
      this.trackScheduledNode(osc)
    }
    this.trackScheduledNode(voice.subOsc)
    this.trackScheduledNode(voice.lfoOsc)
  }

  private buildVoice({
    context,
    dest,
    midiNote,
    velocity,
    startTimeSec,
  }: {
    readonly context: AudioContext
    readonly dest: AudioNode
    readonly midiNote: number
    readonly velocity: number
    readonly startTimeSec: number
  }): ActiveSynthVoice {
    const { osc, filter, env, lfo } = this.patch
    const shiftedNote = midiNote + osc.octaveOffset * 12
    const baseFreq = midiNoteToFrequency(shiftedNote)

    // Filter + ADSR filter envelope sweep
    const filterNode = context.createBiquadFilter()
    filterNode.type = filter.type
    filterNode.Q.setValueAtTime(filter.resonance, startTimeSec)
    const baseCutoff = filter.cutoffHz
    const peakCutoff = clampNumber(baseCutoff + filter.envAmountHz * velocity, 80, 16000)
    const sustainCutoff = clampNumber(
      baseCutoff + filter.envAmountHz * env.sustain * velocity,
      80,
      16000,
    )
    filterNode.frequency.setValueAtTime(baseCutoff, startTimeSec)
    filterNode.frequency.linearRampToValueAtTime(peakCutoff, startTimeSec + env.attackSec)
    filterNode.frequency.exponentialRampToValueAtTime(
      Math.max(80, sustainCutoff),
      startTimeSec + env.attackSec + env.decaySec,
    )

    // Amp ADSR envelope + LFO tremolo stage
    const envGain = context.createGain()
    const peakGain = velocity * 0.55
    const sustainGain = Math.max(ENV_MIN_GAIN, peakGain * env.sustain)
    envGain.gain.setValueAtTime(ENV_MIN_GAIN, startTimeSec)
    envGain.gain.linearRampToValueAtTime(peakGain, startTimeSec + env.attackSec)
    envGain.gain.exponentialRampToValueAtTime(
      sustainGain,
      startTimeSec + env.attackSec + env.decaySec,
    )

    const lfoAmpGain = context.createGain()
    lfoAmpGain.gain.setValueAtTime(1, startTimeSec)

    filterNode.connect(envGain)
    envGain.connect(lfoAmpGain)
    lfoAmpGain.connect(dest)

    // Unison main oscillators + sine sub-oscillator
    const offsets = unisonDetuneOffsets(osc.unisonVoices, osc.detuneCents)
    const oscNormGain = context.createGain()
    oscNormGain.gain.setValueAtTime(1 / Math.sqrt(offsets.length), startTimeSec)
    oscNormGain.connect(filterNode)

    const oscillators: OscillatorNode[] = []
    for (const detune of offsets) {
      const node = context.createOscillator()
      node.type = osc.waveform
      node.frequency.setValueAtTime(baseFreq, startTimeSec)
      node.detune.setValueAtTime(detune, startTimeSec)
      node.connect(oscNormGain)
      node.start(startTimeSec)
      oscillators.push(node)
    }

    const subOsc = context.createOscillator()
    subOsc.type = 'sine'
    subOsc.frequency.setValueAtTime(baseFreq * 0.5, startTimeSec)
    const subGain = context.createGain()
    subGain.gain.setValueAtTime(osc.subLevel * 0.65, startTimeSec)
    subOsc.connect(subGain)
    subGain.connect(filterNode)
    subOsc.start(startTimeSec)

    // Per-voice LFO routed to pitch, filter cutoff, and amp tremolo via dedicated depth gains
    const lfoOsc = context.createOscillator()
    lfoOsc.type = lfo.waveform
    lfoOsc.frequency.setValueAtTime(
      computeLfoFrequencyHz({ lfo, bpm: this.bpm }),
      startTimeSec,
    )
    const lfoPitchGain = context.createGain()
    const lfoFilterGain = context.createGain()
    const lfoAmpModGain = context.createGain()
    lfoOsc.connect(lfoPitchGain)
    lfoOsc.connect(lfoFilterGain)
    lfoOsc.connect(lfoAmpModGain)

    for (const node of oscillators) {
      lfoPitchGain.connect(node.detune)
    }
    lfoPitchGain.connect(subOsc.detune)
    lfoFilterGain.connect(filterNode.frequency)
    lfoAmpModGain.connect(lfoAmpGain.gain)
    lfoOsc.start(startTimeSec)

    const voice: ActiveSynthVoice = {
      midiNote,
      oscillators,
      subOsc,
      subGain,
      filter: filterNode,
      envGain,
      lfoAmpGain,
      lfoOsc,
      lfoPitchGain,
      lfoFilterGain,
      lfoAmpModGain,
      startTimeSec,
      attackSec: env.attackSec,
      decaySec: env.decaySec,
      peakGain,
      sustainGain,
      keyHeld: true,
    }
    this.applyLfoDepths({ voice, now: startTimeSec })
    return voice
  }

  private applyPatchToVoice({
    voice,
    context,
    now,
  }: {
    readonly voice: ActiveSynthVoice
    readonly context: AudioContext
    readonly now: number
  }): void {
    const { osc, filter, lfo } = this.patch
    const shiftedNote = voice.midiNote + osc.octaveOffset * 12
    const baseFreq = midiNoteToFrequency(shiftedNote)
    const count = voice.oscillators.length
    const offsets = unisonDetuneOffsets(
      count === 1 ? 1 : count === 2 ? 2 : 3,
      osc.detuneCents,
    )

    voice.oscillators.forEach((node, idx) => {
      node.type = osc.waveform
      node.frequency.setTargetAtTime(baseFreq, now, 0.015)
      node.detune.setTargetAtTime(offsets[idx] ?? 0, now, 0.015)
    })
    voice.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.015)
    voice.subGain.gain.setTargetAtTime(osc.subLevel * 0.65, now, 0.02)

    voice.filter.type = filter.type
    voice.filter.frequency.cancelScheduledValues(now)
    voice.filter.frequency.setTargetAtTime(filter.cutoffHz, now, 0.02)
    voice.filter.Q.setTargetAtTime(filter.resonance, now, 0.02)

    voice.lfoOsc.type = lfo.waveform
    voice.lfoOsc.frequency.setTargetAtTime(
      computeLfoFrequencyHz({ lfo, bpm: this.bpm }),
      now,
      0.015,
    )
    this.applyLfoDepths({ voice, now })
    void context
  }

  private applyLfoDepths({
    voice,
    now,
  }: {
    readonly voice: ActiveSynthVoice
    readonly now: number
  }): void {
    const { lfo, filter } = this.patch
    const active = lfo.enabled && lfo.depth > 0
    const pitchDepth = active && lfo.audioTarget === 'pitch' ? lfo.depth * 85 : 0
    const filterDepth =
      active && lfo.audioTarget === 'filter'
        ? lfo.depth * Math.min(3600, filter.cutoffHz * 0.85)
        : 0
    const ampDepth = active && lfo.audioTarget === 'amp' ? lfo.depth * 0.45 : 0

    voice.lfoPitchGain.gain.setTargetAtTime(pitchDepth, now, 0.015)
    voice.lfoFilterGain.gain.setTargetAtTime(filterDepth, now, 0.015)
    voice.lfoAmpModGain.gain.setTargetAtTime(ampDepth, now, 0.015)
  }

  private stopVoice({
    voice,
    now,
    releaseSec,
    scheduledFuture = false,
  }: {
    readonly voice: ActiveSynthVoice
    readonly now: number
    readonly releaseSec: number
    readonly scheduledFuture?: boolean
  }): void {
    const safeRelease = Math.max(0.02, releaseSec)
    const releaseLevel = computeEnvelopeGainAtTime({
      startTimeSec: voice.startTimeSec,
      attackSec: voice.attackSec,
      decaySec: voice.decaySec,
      peakGain: voice.peakGain,
      sustainGain: voice.sustainGain,
      timeSec: now,
    })

    // Anchor or finish the active ADSR segment at release time so gain never jumps to 1.0
    voice.envGain.gain.cancelScheduledValues(now)
    if (scheduledFuture) {
      const attackEnd = voice.startTimeSec + voice.attackSec
      const decayEnd = attackEnd + voice.decaySec
      if (now <= voice.startTimeSec) {
        voice.envGain.gain.setValueAtTime(ENV_MIN_GAIN, now)
      } else if (now <= attackEnd) {
        voice.envGain.gain.linearRampToValueAtTime(releaseLevel, now)
      } else if (now <= decayEnd) {
        voice.envGain.gain.exponentialRampToValueAtTime(releaseLevel, now)
      } else {
        voice.envGain.gain.setValueAtTime(releaseLevel, now)
      }
    } else {
      voice.envGain.gain.setValueAtTime(releaseLevel, now)
    }
    voice.envGain.gain.exponentialRampToValueAtTime(ENV_RELEASE_END_GAIN, now + safeRelease)

    const stopAt = now + safeRelease + 0.03
    for (const node of voice.oscillators) {
      try {
        node.stop(stopAt)
      } catch {
        // Ignore already-stopped nodes
      }
    }
    for (const node of [voice.subOsc, voice.lfoOsc]) {
      try {
        node.stop(stopAt)
      } catch {
        // Ignore already-stopped nodes
      }
    }
  }

  private trackScheduledNode(node: AudioScheduledSourceNode): void {
    this.scheduledNodes.push(node)
    node.onended = () => {
      const idx = this.scheduledNodes.indexOf(node)
      if (idx >= 0) {
        this.scheduledNodes.splice(idx, 1)
      }
    }
  }

  private ensureGraph(context: AudioContext): void {
    if (this.masterGain) {
      return
    }
    const masterGain = context.createGain()
    masterGain.gain.setValueAtTime(this.patch.gain * 0.36, context.currentTime)
    const analyser = context.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.72
    masterGain.connect(analyser)
    analyser.connect(context.destination)
    this.masterGain = masterGain
    this.analyser = analyser
  }
}
