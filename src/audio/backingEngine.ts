import type {
  CrescendoIntensity,
  DrumVoice,
  HarmonyChord,
  PhraseOutcomeStatus,
} from '../music-core'
import { midiNoteToFrequency } from './pianoEngine'
import type { WebAudioClock } from './webAudioClock'

export interface ScheduleChordParams {
  readonly chord: HarmonyChord
  readonly startTimeSec: number
  readonly durationSec: number
  readonly intensity?: CrescendoIntensity
  readonly bpm?: number
}

export interface ScheduleClickParams {
  readonly timeSec: number
  readonly accented: boolean
}

export interface ScheduleBossCueParams {
  readonly voice: DrumVoice
  readonly timeSec: number
}

export interface ScheduleBackingDrumParams {
  readonly voice: DrumVoice
  readonly timeSec: number
}

export interface ScheduleBossDrumParams {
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

  // Schedule an intensity-layered synth pad, bass, and arpeggio crescendo on the Web Audio clock
  scheduleChord({
    chord,
    startTimeSec,
    durationSec,
    intensity = 1,
    bpm = 84,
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
    const dur = Math.max(0.2, durationSec)
    const gridEnd = startTimeSec + dur
    const end = Math.max(start + 0.2, gridEnd)

    // Scale filter brightness and pad richness with crescendo intensity (0..3)
    const cutoffByTier = [680, 1050, 1550, 2250] as const
    const gainByTier = [0.12, 0.15, 0.17, 0.19] as const

    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoffByTier[intensity], start)
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, cutoffByTier[intensity] * 0.58),
      end,
    )

    const chordGain = context.createGain()
    chordGain.gain.setValueAtTime(0.001, start)
    chordGain.gain.linearRampToValueAtTime(gainByTier[intensity], start + 0.08)
    chordGain.gain.setValueAtTime(
      gainByTier[intensity] * 0.85,
      Math.max(start + 0.1, end - 0.18),
    )
    chordGain.gain.exponentialRampToValueAtTime(0.0008, end)

    filter.connect(chordGain)
    chordGain.connect(dest)

    for (const midiNote of chord.midiNotes) {
      const osc = context.createOscillator()
      osc.type = intensity >= 3 ? 'sawtooth' : 'triangle'
      osc.frequency.setValueAtTime(midiNoteToFrequency(midiNote), start)
      if (intensity >= 3) {
        osc.detune.setValueAtTime(midiNote % 2 === 0 ? 5 : -5, start)
      }
      osc.connect(filter)
      osc.start(start)
      osc.stop(end + 0.02)
      this.trackNode(osc)
    }

    // Tier 1+: warm sub-bass octave beneath the chord root
    if (intensity >= 1 && chord.midiNotes.length > 0) {
      const subOsc = context.createOscillator()
      const subGain = context.createGain()
      subOsc.type = 'sine'
      subOsc.frequency.setValueAtTime(
        midiNoteToFrequency(chord.midiNotes[0] - 12),
        start,
      )
      subGain.gain.setValueAtTime(0.001, start)
      subGain.gain.linearRampToValueAtTime(0.14 + intensity * 0.02, start + 0.05)
      subGain.gain.exponentialRampToValueAtTime(0.001, end)
      subOsc.connect(subGain)
      subGain.connect(dest)
      subOsc.start(start)
      subOsc.stop(end + 0.02)
      this.trackNode(subOsc)
    }

    // Every tier gets an arpeggio so the beat is audible under long held chords
    this.schedulePulse({ chord, gridStartSec: startTimeSec, end: gridEnd, intensity, bpm })
  }

  // Plucked chord-tone arpeggio on the beat grid: soft quarters at tiers 0-1, eighths at 2+
  private schedulePulse({
    chord,
    gridStartSec,
    end,
    intensity,
    bpm,
  }: {
    chord: HarmonyChord
    gridStartSec: number
    end: number
    intensity: CrescendoIntensity
    bpm: number
  }): void {
    const context = this.clock.getContext()
    const dest = this.masterGain
    if (!context || !dest || chord.midiNotes.length === 0) {
      return
    }
    const beatSec = 60 / Math.max(40, bpm)
    const stepsPerBeat = intensity >= 2 ? 2 : 1
    const stepSec = beatSec / stepsPerBeat

    // Quarter pulses cycle through every chord tone an octave up; eighths keep the upper voices
    const arpNotes =
      stepsPerBeat === 1 ? chord.midiNotes.map((n) => n + 12) : chord.midiNotes.slice(1)
    const pool = arpNotes.length > 0 ? arpNotes : chord.midiNotes

    // Stay on the beat grid, skipping steps that are already in the past
    for (let i = 0; gridStartSec + i * stepSec < end - 0.05; i += 1) {
      const noteTime = gridStartSec + i * stepSec
      if (noteTime < context.currentTime) {
        continue
      }
      const onBeat = i % stepsPerBeat === 0
      const downbeat = onBeat && (i / stepsPerBeat) % 4 === 0
      const midiNote = pool[i % pool.length] + (intensity >= 3 && i % 4 === 0 ? 12 : 0)

      // Accent beats so the quarter-note pulse reads clearly even inside eighths
      const peak =
        intensity >= 3 ? 0.085 : intensity >= 2 ? (onBeat ? 0.07 : 0.045) : downbeat ? 0.075 : 0.055
      const decaySec = Math.min(stepsPerBeat === 1 ? 0.3 : 0.22, stepSec * 0.9)
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.type = intensity >= 3 ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(midiNoteToFrequency(midiNote), noteTime)
      gain.gain.setValueAtTime(0.001, noteTime)
      gain.gain.linearRampToValueAtTime(peak, noteTime + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0008, noteTime + decaySec)
      osc.connect(gain)
      gain.connect(dest)
      osc.start(noteTime)
      osc.stop(noteTime + decaySec + 0.02)
      this.trackNode(osc)
    }
  }

  // Play a clear musical chime when advancing to the next section, completing, or retrying
  playPhraseOutcomeStinger(status: PhraseOutcomeStatus): void {
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    this.ensureGraph(context)
    const dest = this.masterGain
    if (!dest) {
      return
    }

    const now = context.currentTime
    const notes =
      status === 'song-complete'
        ? [69, 73, 76, 81, 85]
        : status === 'passed'
          ? [69, 73, 76, 83]
          : [64, 60]
    const spacingSec = status === 'retrying' ? 0.11 : 0.065

    notes.forEach((midiNote, idx) => {
      const start = now + idx * spacingSec
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.type = status === 'retrying' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(midiNoteToFrequency(midiNote), start)
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.linearRampToValueAtTime(
        status === 'retrying' ? 0.11 : 0.14,
        start + 0.015,
      )
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.42)
      osc.connect(gain)
      gain.connect(dest)
      osc.start(start)
      osc.stop(start + 0.45)
      this.trackNode(osc)
    })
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

  // Schedule a soft automated drum hit for voices temporarily dropped during layer isolation
  scheduleBackingDrum({ voice, timeSec }: ScheduleBackingDrumParams): void {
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
    if (voice === 'hihat-closed' || voice === 'hihat-open' || voice === 'crash' || voice === 'ride') {
      const duration = voice === 'hihat-closed' ? 0.045 : voice === 'crash' ? 0.24 : 0.14
      const gainLevel = voice === 'hihat-closed' ? 0.045 : 0.06
      const filterHz = voice === 'crash' ? 3200 : 5800
      this.scheduleSoftNoiseHit({ context, dest, start, duration, filterHz, gainLevel })
      return
    }

    // Soft pitched drum body for kick, snare, and toms
    const osc = context.createOscillator()
    const gain = context.createGain()
    const profiles: Record<string, { startHz: number; endHz: number; dur: number; peak: number }> = {
      kick: { startHz: 118, endHz: 44, dur: 0.14, peak: 0.13 },
      snare: { startHz: 210, endHz: 120, dur: 0.09, peak: 0.08 },
      'tom-high': { startHz: 230, endHz: 150, dur: 0.12, peak: 0.08 },
      'tom-mid': { startHz: 175, endHz: 112, dur: 0.13, peak: 0.08 },
      'tom-low': { startHz: 130, endHz: 82, dur: 0.14, peak: 0.09 },
    }
    const profile = profiles[voice] ?? profiles.snare
    osc.type = 'sine'
    osc.frequency.setValueAtTime(profile.startHz, start)
    osc.frequency.exponentialRampToValueAtTime(profile.endHz, start + profile.dur)
    gain.gain.setValueAtTime(profile.peak, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + profile.dur)
    osc.connect(gain)
    gain.connect(dest)
    osc.start(start)
    osc.stop(start + profile.dur + 0.02)
    this.trackNode(osc)

    if (voice === 'snare') {
      this.scheduleSoftNoiseHit({
        context,
        dest,
        start,
        duration: 0.085,
        filterHz: 1900,
        gainLevel: 0.055,
      })
    }
  }

  // Schedule a loud, punchy house-kit drum hit so Traversal boss call phrases cut clearly through the mix
  scheduleBossDrum({ voice, timeSec }: ScheduleBossDrumParams): void {
    const context = this.clock.getContext()
    if (!context || context.state !== 'running') {
      return
    }
    this.ensureGraph(context)
    const dest = context.destination

    const start = Math.max(context.currentTime, timeSec)
    if (voice === 'hihat-closed' || voice === 'hihat-open' || voice === 'crash' || voice === 'ride') {
      const duration = voice === 'hihat-closed' ? 0.06 : voice === 'crash' ? 0.3 : 0.18
      const gainLevel = voice === 'hihat-closed' ? 0.38 : 0.42
      const filterHz = voice === 'hihat-closed' ? 6800 : 4400
      this.scheduleSoftNoiseHit({ context, dest, start, duration, filterHz, gainLevel })
      return
    }

    // Loud, punchy 909-inspired house drum body for kick, snare/clap, and toms
    const osc = context.createOscillator()
    const gain = context.createGain()
    const profiles: Record<string, { startHz: number; endHz: number; dur: number; peak: number }> = {
      kick: { startHz: 175, endHz: 44, dur: 0.19, peak: 0.78 },
      snare: { startHz: 265, endHz: 140, dur: 0.11, peak: 0.44 },
      'tom-high': { startHz: 270, endHz: 170, dur: 0.15, peak: 0.45 },
      'tom-mid': { startHz: 205, endHz: 125, dur: 0.16, peak: 0.45 },
      'tom-low': { startHz: 150, endHz: 88, dur: 0.17, peak: 0.48 },
    }
    const profile = profiles[voice] ?? profiles.snare
    osc.type = 'sine'
    osc.frequency.setValueAtTime(profile.startHz, start)
    osc.frequency.exponentialRampToValueAtTime(profile.endHz, start + profile.dur)
    gain.gain.setValueAtTime(profile.peak, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + profile.dur)
    osc.connect(gain)
    gain.connect(dest)
    osc.start(start)
    osc.stop(start + profile.dur + 0.02)
    this.trackNode(osc)

    if (voice === 'kick') {
      // Crisp beater attack so the boss's 4-on-the-floor kick is unmistakable
      this.scheduleSoftNoiseHit({
        context,
        dest,
        start,
        duration: 0.022,
        filterHz: 1800,
        gainLevel: 0.3,
      })
    } else if (voice === 'snare') {
      // Loud house clap/snare snap
      this.scheduleSoftNoiseHit({
        context,
        dest,
        start,
        duration: 0.13,
        filterHz: 1450,
        gainLevel: 0.5,
      })
    }
  }

  private scheduleSoftNoiseHit({
    context,
    dest,
    start,
    duration,
    filterHz,
    gainLevel,
  }: {
    context: AudioContext
    dest: AudioNode
    start: number
    duration: number
    filterHz: number
    gainLevel: number
  }): void {
    const sampleCount = Math.max(1, Math.floor(context.sampleRate * duration))
    const buffer = context.createBuffer(1, sampleCount, context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1
    }

    const noise = context.createBufferSource()
    noise.buffer = buffer
    const filter = context.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.setValueAtTime(filterHz, start)
    const gain = context.createGain()
    gain.gain.setValueAtTime(gainLevel, start)
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(dest)
    noise.start(start)
    noise.stop(start + duration + 0.01)
    this.trackNode(noise)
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

// Scheduling surface GameSession needs, so previews can swap in a silent backing
export type BackingScheduler = Pick<
  WebAudioBackingEngine,
  | 'setChordsEnabled'
  | 'isChordsEnabled'
  | 'setClickEnabled'
  | 'isClickEnabled'
  | 'scheduleChord'
  | 'scheduleClick'
  | 'scheduleBossCue'
  | 'scheduleBackingDrum'
  | 'scheduleBossDrum'
  | 'playPhraseOutcomeStinger'
  | 'stopAll'
>

// No-op backing for muted sessions such as the Studio level preview
export class SilentBackingEngine implements BackingScheduler {
  setChordsEnabled(): void {}
  isChordsEnabled(): boolean {
    return false
  }
  setClickEnabled(): void {}
  isClickEnabled(): boolean {
    return false
  }
  scheduleChord(): void {}
  scheduleClick(): void {}
  scheduleBossCue(): void {}
  scheduleBackingDrum(): void {}
  scheduleBossDrum(): void {}
  playPhraseOutcomeStinger(): void {}
  stopAll(): void {}
}
