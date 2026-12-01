import {
  mapRealTimeToAudioTime,
  type AudioClock,
  type ClockSnapshot,
} from '../music-core'

// Authoritative Web Audio clock bridging performance.now() and AudioContext.currentTime
export class WebAudioClock implements AudioClock {
  private context: AudioContext | null = null
  private calibrationOffsetMs = 0

  // Create or resume the AudioContext on a user gesture with interactive (low-latency) hint
  async ensureRunning(): Promise<AudioContext> {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: 'interactive' })
    }
    if (this.context.state === 'suspended') {
      await this.context.resume()
    }
    return this.context
  }

  getContext(): AudioContext | null {
    return this.context
  }

  getState(): AudioContextState | 'uninitialized' {
    return this.context ? this.context.state : 'uninitialized'
  }

  getCalibrationOffsetMs(): number {
    return this.calibrationOffsetMs
  }

  setCalibrationOffsetMs(offsetMs: number): void {
    this.calibrationOffsetMs = Math.max(-200, Math.min(200, offsetMs))
  }

  now(): ClockSnapshot {
    const realTimeMs = performance.now()
    if (!this.context) {
      return {
        audioTimeSec: 0,
        realTimeMs,
        baseLatencySec: 0,
        outputLatencySec: 0,
        calibrationOffsetMs: this.calibrationOffsetMs,
      }
    }

    const withOutputLatency = this.context as AudioContext & {
      outputLatency?: number
    }

    return {
      audioTimeSec: this.context.currentTime,
      realTimeMs,
      baseLatencySec: this.context.baseLatency ?? 0,
      outputLatencySec: withOutputLatency.outputLatency ?? 0,
      calibrationOffsetMs: this.calibrationOffsetMs,
    }
  }

  realTimeToAudioTime(realTimeMs: number): number {
    const snapshot = this.now()
    if (!this.context) {
      return 0
    }
    return mapRealTimeToAudioTime({
      eventRealTimeMs: realTimeMs,
      anchorRealTimeMs: snapshot.realTimeMs,
      anchorAudioTimeSec: snapshot.audioTimeSec,
      calibrationOffsetMs: this.calibrationOffsetMs,
    })
  }

  async dispose(): Promise<void> {
    if (this.context) {
      await this.context.close()
      this.context = null
    }
  }
}
