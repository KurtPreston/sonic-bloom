export interface TransportPosition {
  readonly running: boolean
  readonly rawBeat: number
  readonly beatInLoop: number
  readonly measure: number
  readonly beatInMeasure: number
  readonly loopIteration: number
  readonly inCountIn: boolean
  readonly bpm: number
}

export interface BeatTransportOptions {
  readonly bpm?: number
  readonly beatsPerMeasure?: number
  readonly loopBeats?: number
  readonly countInBeats?: number
}

export function msToBeats(ms: number, bpm: number): number {
  return (ms / 1000) * (bpm / 60)
}

export function beatsToMs(beats: number, bpm: number): number {
  return (beats * 60000) / bpm
}

// Web Audio clock-driven musical transport with count-in, looping, and smooth tempo changes
export class BeatTransport {
  private bpm: number
  private readonly beatsPerMeasure: number
  private loopBeats: number
  private countInBeats: number
  private running = false
  private paused = false
  private anchorAudioTimeSec = 0
  private anchorBeat = 0

  constructor({
    bpm = 85,
    beatsPerMeasure = 4,
    loopBeats = 16,
    countInBeats = 4,
  }: BeatTransportOptions = {}) {
    this.bpm = bpm
    this.beatsPerMeasure = beatsPerMeasure
    this.loopBeats = loopBeats
    this.countInBeats = countInBeats
  }

  getBpm(): number {
    return this.bpm
  }

  getLoopBeats(): number {
    return this.loopBeats
  }

  getBeatsPerMeasure(): number {
    return this.beatsPerMeasure
  }

  isRunning(): boolean {
    return this.running
  }

  isPaused(): boolean {
    return this.paused
  }

  setLoopBeats(loopBeats: number): void {
    this.loopBeats = Math.max(4, loopBeats)
  }

  setCountInBeats(countInBeats: number): void {
    this.countInBeats = Math.max(0, countInBeats)
  }

  // Start or restart from the beginning of the count-in at the given audio clock timestamp
  start(audioTimeSec: number): void {
    this.running = true
    this.paused = false
    this.anchorAudioTimeSec = audioTimeSec
    this.anchorBeat = -this.countInBeats
  }

  // Start so that the given beat lands exactly at audioTimeSec
  startAtBeat({ audioTimeSec, beat }: { audioTimeSec: number; beat: number }): void {
    this.running = true
    this.paused = false
    this.anchorAudioTimeSec = audioTimeSec
    this.anchorBeat = beat
  }

  // Freeze playback at the current beat position so the app can idle while unfocused
  pause(audioTimeSec: number): void {
    if (!this.running) {
      return
    }
    this.anchorBeat = this.getRawBeat(audioTimeSec)
    this.running = false
    this.paused = true
  }

  // Resume playback from the frozen beat position at the given audio clock timestamp
  resume(audioTimeSec: number): void {
    if (!this.paused) {
      return
    }
    this.anchorAudioTimeSec = audioTimeSec
    this.running = true
    this.paused = false
  }

  // Stop playback and reset to pre-count-in
  stop(): void {
    this.running = false
    this.paused = false
    this.anchorAudioTimeSec = 0
    this.anchorBeat = -this.countInBeats
  }

  // Update BPM while preserving the exact musical beat position at audioTimeSec
  setBpm(nextBpm: number, audioTimeSec: number): void {
    const clamped = Math.max(40, Math.min(180, nextBpm))
    if (this.running) {
      this.anchorBeat = this.getRawBeat(audioTimeSec)
      this.anchorAudioTimeSec = audioTimeSec
    }
    this.bpm = clamped
  }

  getRawBeat(audioTimeSec: number): number {
    if (!this.running) {
      return this.anchorBeat
    }
    const elapsedSec = Math.max(0, audioTimeSec - this.anchorAudioTimeSec)
    return this.anchorBeat + (elapsedSec * this.bpm) / 60
  }

  // Convert a raw beat back into the authoritative Web Audio clock domain
  rawBeatToAudioTime(rawBeat: number): number {
    const deltaBeats = rawBeat - this.anchorBeat
    return this.anchorAudioTimeSec + (deltaBeats * 60) / this.bpm
  }

  getPosition(audioTimeSec: number): TransportPosition {
    const rawBeat = this.getRawBeat(audioTimeSec)
    const inCountIn = rawBeat < 0

    if (inCountIn) {
      return {
        running: this.running,
        rawBeat,
        beatInLoop: rawBeat,
        measure: 0,
        beatInMeasure: Math.floor(rawBeat) + this.countInBeats + 1,
        loopIteration: 0,
        inCountIn: true,
        bpm: this.bpm,
      }
    }

    const loopIteration = Math.floor(rawBeat / this.loopBeats)
    const beatInLoop = rawBeat - loopIteration * this.loopBeats
    const measure = Math.floor(beatInLoop / this.beatsPerMeasure) + 1
    const beatInMeasure = (beatInLoop % this.beatsPerMeasure) + 1

    return {
      running: this.running,
      rawBeat,
      beatInLoop,
      measure,
      beatInMeasure,
      loopIteration,
      inCountIn: false,
      bpm: this.bpm,
    }
  }
}
