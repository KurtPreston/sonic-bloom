export interface ClockSnapshot {
  readonly audioTimeSec: number
  readonly realTimeMs: number
  readonly baseLatencySec: number
  readonly outputLatencySec: number
  readonly calibrationOffsetMs: number
}

export interface AudioClock {
  now(): ClockSnapshot
  realTimeToAudioTime(realTimeMs: number): number
  getCalibrationOffsetMs(): number
  setCalibrationOffsetMs(offsetMs: number): void
  getState(): AudioContextState | 'uninitialized'
}

export interface RealTimeToAudioParams {
  readonly eventRealTimeMs: number
  readonly anchorRealTimeMs: number
  readonly anchorAudioTimeSec: number
  readonly calibrationOffsetMs?: number
}

// Convert a monotonic performance.now() timestamp into the authoritative Web Audio clock domain
export function mapRealTimeToAudioTime({
  eventRealTimeMs,
  anchorRealTimeMs,
  anchorAudioTimeSec,
  calibrationOffsetMs = 0,
}: RealTimeToAudioParams): number {
  const deltaSec = (eventRealTimeMs - anchorRealTimeMs + calibrationOffsetMs) / 1000
  return Math.max(0, anchorAudioTimeSec + deltaSec)
}

// Clamp normalized velocity values into [0, 1]
export function normalizeVelocity(rawVelocity: number): number {
  if (Number.isNaN(rawVelocity) || rawVelocity <= 0) {
    return 0
  }
  if (rawVelocity >= 1) {
    return 1
  }
  return rawVelocity
}

// Convert 7-bit MIDI velocity (0-127) into normalized [0, 1]
export function midiVelocityToNormalized(midiVelocity: number): number {
  return normalizeVelocity(midiVelocity / 127)
}
