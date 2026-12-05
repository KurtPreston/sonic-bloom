import { SilentBackingEngine } from '../audio'
import { GameSession } from '../game'
import type { AudioClock, PerformanceEvent } from '../music-core'
import { compileSongToPreviewChart, type PreviewRegion } from './previewChart'
import type { SongProject } from './types'

// Beats of drift between preview and arrangement before the preview restarts (seek or loop wrap)
const RESYNC_TOLERANCE_BEATS = 0.5
const MEASURE_SNAP_EPSILON = 0.02

export interface LevelPreviewSyncParams {
  readonly project: SongProject
  readonly playing: boolean
  // Arrangement beat currently audible
  readonly arrangementBeat: number
  // Looped region when auditioning a placed clip; null plays the whole arrangement
  readonly region: PreviewRegion | null
}

// Silent, self-playing Traversal session that mirrors Studio audition playback
export class LevelPreview {
  readonly session: GameSession
  private readonly clock: AudioClock
  private project: SongProject | null = null
  private region: PreviewRegion | null = null
  // Arrangement beat at which the preview chart's beat 0 sits
  private chartStartBeat = 0
  private started = false
  private firedKeys = new Set<string>()
  private nextEventId = 1

  constructor({ clock }: { clock: AudioClock }) {
    this.clock = clock
    this.session = new GameSession({ clock, backing: new SilentBackingEngine() })
    this.session.setMode('traversal')
  }

  isActive(): boolean {
    return this.started
  }

  // Follow the arrangement playhead, restarting on project/region changes, seeks, and loop wraps
  sync({ project, playing, arrangementBeat, region }: LevelPreviewSyncParams): void {
    if (!playing) {
      this.stop()
      return
    }
    const sameSource = project === this.project && sameRegion(region, this.region)
    if (this.started && sameSource) {
      const expected = arrangementBeat - this.chartStartBeat
      const actual = this.session.transport.getRawBeat(this.clock.now().audioTimeSec)
      if (Math.abs(actual - expected) <= RESYNC_TOLERANCE_BEATS) {
        return
      }
    }
    this.restart({ project, arrangementBeat, region })
  }

  // Autoplay due notes, then advance the session
  step(dtSec: number): void {
    if (!this.started) {
      return
    }
    this.autoplay()
    this.session.step(dtSec)
  }

  stop(): void {
    if (!this.started) {
      return
    }
    this.started = false
    this.session.stop()
  }

  // Compile from the next measure boundary and count in to it
  private restart({
    project,
    arrangementBeat,
    region,
  }: {
    project: SongProject
    arrangementBeat: number
    region: PreviewRegion | null
  }): void {
    const beatsPerMeasure = project.beatsPerMeasure
    const regionStart = region?.startMeasure ?? 0
    const regionEnd = region ? region.startMeasure + region.lengthMeasures : project.totalMeasures
    const measureFloat = arrangementBeat / beatsPerMeasure
    const nearest = Math.round(measureFloat)
    const startMeasure = Math.abs(measureFloat - nearest) < MEASURE_SNAP_EPSILON ? nearest : Math.ceil(measureFloat)
    const clampedStart = Math.max(regionStart, Math.min(startMeasure, regionEnd - 1))

    // Build the chart for the rest of the region and align its beat 0 with the arrangement
    const chart = compileSongToPreviewChart(project, {
      startMeasure: clampedStart,
      lengthMeasures: Math.max(1, regionEnd - clampedStart),
    })
    this.session.setCustomTraversalSong(chart)
    this.chartStartBeat = clampedStart * beatsPerMeasure
    this.session.startAtBeat(arrangementBeat - this.chartStartBeat)
    this.project = project
    this.region = region
    this.firedKeys.clear()
    this.started = true
  }

  // Feed perfectly timed hits for every player note that has come due
  private autoplay(): void {
    const audioNow = this.clock.now().audioTimeSec
    const transport = this.session.transport
    const nowBeat = transport.getRawBeat(audioNow)
    const run = this.session.getActiveRun()
    for (const note of run.section.expectedDrums) {
      const targetBeat = run.startBeat + note.beat
      const key = `${run.runId}:${note.id}`
      if (note.role !== 'player' || targetBeat > nowBeat || this.firedKeys.has(key)) {
        continue
      }
      this.firedKeys.add(key)
      this.session.handlePerformanceEvent(this.createHit({ voice: note.voice, audioTimeSec: transport.rawBeatToAudioTime(targetBeat) }))
    }
  }

  private createHit({ voice, audioTimeSec }: { voice: PerformanceEvent['voice']; audioTimeSec: number }): PerformanceEvent {
    return {
      id: this.nextEventId++,
      kind: 'note-on',
      instrument: 'drums',
      voice,
      velocity: 0.9,
      source: 'replay',
      realTimeMs: audioTimeSec * 1000,
      audioTimeSec,
      receivedAtMs: audioTimeSec * 1000,
    }
  }
}

function sameRegion(a: PreviewRegion | null, b: PreviewRegion | null): boolean {
  if (a === null || b === null) {
    return a === b
  }
  return a.startMeasure === b.startMeasure && a.lengthMeasures === b.lengthMeasures
}
