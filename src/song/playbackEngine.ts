import type { WebAudioClock, WebAudioDrumEngine } from '../audio'
import {
  DEFAULT_AV_SYNTH_PRESETS,
  WebAudioAvSynthEngine,
  type AvSynthPatch,
} from '../synth'
import {
  compileSongProject,
  evaluatePatchAtBeat,
  type CompiledControllerEvent,
  type CompiledDrumEvent,
  type CompiledSong,
  type CompiledSynthEvent,
} from './compiler'
import { createChordBlock, resolveChordDegreeToMidi } from './chords'
import type { PhaseBlock, SongClip, SongInstrument, SongProject } from './types'
import { SongVisualFeed } from './visualFeed'

const LOOKAHEAD_SEC = 0.14

export interface AuditionClipTarget {
  readonly kind: 'clip'
  readonly clipId: string
  readonly placementId?: string
  readonly instrumentId?: string
  readonly startMeasure?: number
  readonly lengthMeasures?: number
}

export interface AuditionRegionTarget {
  readonly kind: 'phase' | 'chord'
  readonly id: string
  readonly startMeasure: number
  readonly lengthMeasures: number
}

export type AuditionTarget = AuditionClipTarget | AuditionRegionTarget

export type StudioAuditionKind =
  | 'arrangement'
  | 'placed-clip'
  | 'library-clip'
  | 'phase'
  | 'chord'

export interface StudioAuditionState {
  readonly playing: boolean
  readonly currentBeat: number
  readonly currentMeasure: number
  readonly kind: StudioAuditionKind
  // Looped arrangement measures for a placed clip, phase, or chord; null otherwise
  readonly region: { readonly startMeasure: number; readonly lengthMeasures: number } | null
}

export interface TraversalScheduleParams {
  readonly runId: number
  readonly sectionId: string
  readonly sectionStartBeat: number
  readonly sectionTotalBeats: number
  readonly currentBeat: number
  readonly horizonBeat: number
  readonly bpm: number
  readonly beatToAudioTime: (rawBeat: number) => number
}

// Plays compiled multi-lane SongProjects both for Studio audition and Traversal level backing
export class SongPlaybackEngine {
  private readonly clock: WebAudioClock
  private readonly drums: WebAudioDrumEngine
  readonly visuals = new SongVisualFeed()
  private project: SongProject | null = null
  private compiled: CompiledSong | null = null
  private synthEngines = new Map<string, WebAudioAvSynthEngine>()
  private controllerEventsByInst = new Map<string, CompiledControllerEvent[]>()
  private phaseById = new Map<string, PhaseBlock>()

  // Studio audition loop state
  private auditioning = false
  private auditionStartAudioSec = 0
  private auditionLoopStartBeat = 0
  private auditionLoopLengthBeats = 16
  private auditionStartOffsetBeats = 0
  private auditionTarget: AuditionTarget | null = null
  private scheduledAuditionKeys = new Set<string>()
  private scheduledTraversalKeys = new Set<string>()

  constructor({
    clock,
    drums,
  }: {
    readonly clock: WebAudioClock
    readonly drums: WebAudioDrumEngine
  }) {
    this.clock = clock
    this.drums = drums
  }

  getProject(): SongProject | null {
    return this.project
  }

  getCompiled(): CompiledSong | null {
    return this.compiled
  }

  isAuditioning(): boolean {
    return this.auditioning
  }

  // Load or update the active SongProject, syncing per-instrument synth engines
  setProject(project: SongProject): void {
    this.project = project
    this.compiled = compileSongProject(project)
    this.phaseById = new Map(project.phaseLane.map((p) => [p.id, p]))
    this.visuals.setInstruments(project.instruments)

    // Group controller events per instrument for fast O(k) patch evaluation
    this.controllerEventsByInst.clear()
    for (const event of this.compiled.controllerEvents) {
      const list = this.controllerEventsByInst.get(event.instrumentId) ?? []
      list.push(event)
      this.controllerEventsByInst.set(event.instrumentId, list)
    }

    // Sync WebAudioAvSynthEngine pool with current synth instruments
    const activeSynthIds = new Set<string>()
    for (const inst of project.instruments) {
      if (inst.kind !== 'synth') {
        continue
      }
      activeSynthIds.add(inst.id)
      const basePatch = inst.patch ?? DEFAULT_AV_SYNTH_PRESETS[0]
      let engine = this.synthEngines.get(inst.id)
      if (!engine) {
        engine = new WebAudioAvSynthEngine({
          clock: this.clock,
          initialPatch: basePatch,
        })
        this.synthEngines.set(inst.id, engine)
      } else {
        engine.setPatch(basePatch)
      }
      engine.setBpm(project.bpm)
    }

    // Release engines for removed instruments
    for (const [id, engine] of this.synthEngines.entries()) {
      if (!activeSynthIds.has(id)) {
        engine.releaseAll()
        this.synthEngines.delete(id)
      }
    }
  }

  async unlock(): Promise<void> {
    await this.drums.unlock()
    await Promise.all(
      Array.from(this.synthEngines.values()).map((engine) => engine.unlock()),
    )
  }

  // Start looping audition playback in /studio (full arrangement or selected clip, phase, or chord)
  startAudition(target: AuditionTarget | null = null, fromMeasure = 0): void {
    if (!this.compiled || !this.project) {
      return
    }
    this.stopAll()
    const beatsPerMeasure = this.compiled.beatsPerMeasure
    this.auditionTarget = target

    if (
      target &&
      target.startMeasure !== undefined &&
      target.lengthMeasures !== undefined
    ) {
      this.auditionLoopStartBeat = Math.max(0, target.startMeasure) * beatsPerMeasure
      this.auditionLoopLengthBeats = Math.max(
        beatsPerMeasure,
        target.lengthMeasures * beatsPerMeasure,
      )
      this.auditionStartOffsetBeats = 0
    } else if (target && target.kind === 'clip') {
      const clip = this.project.clips.find((c) => c.id === target.clipId)
      this.auditionLoopStartBeat = 0
      this.auditionLoopLengthBeats =
        clip && clip.kind !== 'controller'
          ? Math.max(beatsPerMeasure, clip.lengthMeasures * beatsPerMeasure)
          : Math.max(beatsPerMeasure, this.compiled.totalBeats)
      this.auditionStartOffsetBeats = 0
    } else {
      this.auditionLoopStartBeat = 0
      this.auditionLoopLengthBeats = Math.max(beatsPerMeasure, this.compiled.totalBeats)
      const clampedBeat = Math.max(0, fromMeasure * beatsPerMeasure)
      this.auditionStartOffsetBeats = clampedBeat % this.auditionLoopLengthBeats
    }

    const audioNow = this.clock.now().audioTimeSec
    this.auditioning = true
    this.auditionStartAudioSec = audioNow + 0.05
    this.scheduledAuditionKeys.clear()
  }

  // Reposition the live audition playhead to a measure in the arrangement
  seekAudition(measure: number): void {
    if (!this.auditioning || !this.compiled) {
      return
    }
    const beatsPerMeasure = this.compiled.beatsPerMeasure
    const totalBeats = Math.max(beatsPerMeasure, this.compiled.totalBeats)
    this.auditionTarget = null
    this.auditionLoopStartBeat = 0
    this.auditionLoopLengthBeats = totalBeats
    this.auditionStartOffsetBeats =
      Math.max(0, measure * beatsPerMeasure) % totalBeats
    this.auditionStartAudioSec = this.clock.now().audioTimeSec + 0.02
    this.scheduledAuditionKeys.clear()
    this.releaseAllSynths()
  }

  stopAudition(): void {
    this.auditioning = false
    this.auditionTarget = null
    this.scheduledAuditionKeys.clear()
    this.releaseAllSynths()
  }

  stopAll(): void {
    this.auditioning = false
    this.auditionTarget = null
    this.scheduledAuditionKeys.clear()
    this.scheduledTraversalKeys.clear()
    this.releaseAllSynths()
  }

  private releaseAllSynths(): void {
    for (const engine of this.synthEngines.values()) {
      engine.releaseAll()
    }
    this.visuals.clear()
  }

  // Build standalone events when looping a clip selected directly from the Clip Library
  private buildStandaloneClipEvents(clip: SongClip): {
    readonly synthEvents: CompiledSynthEvent[]
    readonly drumEvents: CompiledDrumEvent[]
  } {
    if (!this.project) {
      return { synthEvents: [], drumEvents: [] }
    }
    const synthEvents: CompiledSynthEvent[] = []
    const drumEvents: CompiledDrumEvent[] = []

    if (clip.kind === 'drum-grid') {
      const drumInst = this.project.instruments.find((i) => i.kind === 'drums')
      const instrumentId = drumInst?.id ?? 'preview-drums'
      for (const note of clip.notes) {
        drumEvents.push({
          id: `clip-d-${note.id}`,
          instrumentId,
          role: drumInst?.role ?? 'player',
          beat: note.beat,
          voice: note.voice,
          velocity: note.velocity,
          accent: note.accent,
        })
      }
      return { synthEvents, drumEvents }
    }

    const synthInst = this.project.instruments.find((i) => i.kind === 'synth')
    if (!synthInst) {
      return { synthEvents, drumEvents }
    }

    if (clip.kind === 'arpeggiator') {
      const chord =
        this.project.chordLane[0] ??
        createChordBlock({ id: 'preview-ch', symbol: 'Am', startMeasure: 0, lengthMeasures: 1 })
      for (const note of clip.notes) {
        synthEvents.push({
          id: `clip-a-${note.id}`,
          instrumentId: synthInst.id,
          beat: note.beat,
          durationBeats: note.durationBeats,
          midiNote: resolveChordDegreeToMidi({
            chord,
            degree: note.degree,
            octaveOffset: note.octaveOffset,
          }),
          velocity: note.velocity,
        })
      }
    } else if (clip.kind === 'piano-roll') {
      for (const note of clip.notes) {
        synthEvents.push({
          id: `clip-p-${note.id}`,
          instrumentId: synthInst.id,
          beat: note.beat,
          durationBeats: note.durationBeats,
          midiNote: note.midiNote,
          velocity: note.velocity,
        })
      }
    }

    return { synthEvents, drumEvents }
  }

  // Advance Studio audition lookahead scheduling and return the live playhead position
  stepAudition(): StudioAuditionState {
    if (!this.auditioning || !this.project || !this.compiled) {
      return { playing: false, currentBeat: 0, currentMeasure: 0, kind: 'arrangement', region: null }
    }

    const beatsPerMeasure = this.compiled.beatsPerMeasure
    const bpm = this.project.bpm
    const audioNow = this.clock.now().audioTimeSec
    const elapsedSec = Math.max(0, audioNow - this.auditionStartAudioSec)
    const rawElapsedBeats = this.auditionStartOffsetBeats + (elapsedSec * bpm) / 60

    // Resolve loop window and event sources (arrangement vs region/placed clip vs standalone library clip)
    const target = this.auditionTarget
    const targetClip =
      target?.kind === 'clip'
        ? this.project.clips.find((c) => c.id === target.clipId) ?? null
        : null
    const isStandaloneClip = Boolean(
      target?.kind === 'clip' &&
        targetClip &&
        targetClip.kind !== 'controller' &&
        target.startMeasure === undefined,
    )
    const isPlacedClip = Boolean(
      target?.kind === 'clip' &&
        target.startMeasure !== undefined &&
        target.lengthMeasures !== undefined,
    )
    const isRegionTarget = Boolean(
      target && (target.kind === 'phase' || target.kind === 'chord'),
    )
    const isArrangementRegion = isPlacedClip || isRegionTarget

    const loopStartBeat = isArrangementRegion ? this.auditionLoopStartBeat : 0
    const loopLengthBeats = isStandaloneClip && targetClip
      ? Math.max(beatsPerMeasure, targetClip.lengthMeasures * beatsPerMeasure)
      : isArrangementRegion
        ? Math.max(beatsPerMeasure, this.auditionLoopLengthBeats)
        : Math.max(beatsPerMeasure, this.compiled.totalBeats)

    const loopCount = Math.floor(rawElapsedBeats / loopLengthBeats)
    const beatInLoop = rawElapsedBeats % loopLengthBeats
    const currentBeat = loopStartBeat + beatInLoop
    const horizonRawBeat = rawElapsedBeats + (LOOKAHEAD_SEC * bpm) / 60

    const audibleIds =
      isPlacedClip &&
      target?.kind === 'clip' &&
      target.instrumentId &&
      targetClip?.kind !== 'controller'
        ? new Set([target.instrumentId])
        : this.computeAudibleInstrumentIds(this.project.instruments)
    const instById = new Map(this.project.instruments.map((i) => [i.id, i]))

    const standalone =
      isStandaloneClip && targetClip ? this.buildStandaloneClipEvents(targetClip) : null
    const synthSource = standalone ? standalone.synthEvents : this.compiled.synthEvents
    const drumSource = standalone ? standalone.drumEvents : this.compiled.drumEvents

    // Check current loop and next loop (when horizon crosses the loop wrap boundary)
    const maxLoop = Math.floor(horizonRawBeat / loopLengthBeats)
    for (let cycle = loopCount; cycle <= maxLoop; cycle += 1) {
      const cycleStartRawBeat = cycle * loopLengthBeats

      // Schedule synth notes in the lookahead window
      for (const event of synthSource) {
        if (!standalone && !audibleIds.has(event.instrumentId)) {
          continue
        }
        const localBeat = event.beat - loopStartBeat
        if (localBeat < -1e-5 || localBeat >= loopLengthBeats - 1e-5) {
          continue
        }
        const absRawBeat = cycleStartRawBeat + localBeat
        if (absRawBeat < rawElapsedBeats - 0.08 || absRawBeat > horizonRawBeat) {
          continue
        }
        const key = `aud-s-${cycle}-${event.id}`
        if (this.scheduledAuditionKeys.has(key)) {
          continue
        }
        this.scheduledAuditionKeys.add(key)
        const timeSec =
          this.auditionStartAudioSec +
          ((absRawBeat - this.auditionStartOffsetBeats) * 60) / bpm
        this.scheduleSynthNote({
          instrument: instById.get(event.instrumentId),
          midiNote: event.midiNote,
          velocity: event.velocity,
          startTimeSec: timeSec,
          durationSec: (event.durationBeats * 60) / bpm,
          songBeat: event.beat,
          bpm,
        })
      }

      // Schedule drum hits in the lookahead window
      for (const event of drumSource) {
        if (!standalone && !audibleIds.has(event.instrumentId)) {
          continue
        }
        const localBeat = event.beat - loopStartBeat
        if (localBeat < -1e-5 || localBeat >= loopLengthBeats - 1e-5) {
          continue
        }
        const absRawBeat = cycleStartRawBeat + localBeat
        if (absRawBeat < rawElapsedBeats - 0.08 || absRawBeat > horizonRawBeat) {
          continue
        }
        const key = `aud-d-${cycle}-${event.id}`
        if (this.scheduledAuditionKeys.has(key)) {
          continue
        }
        this.scheduledAuditionKeys.add(key)
        const timeSec =
          this.auditionStartAudioSec +
          ((absRawBeat - this.auditionStartOffsetBeats) * 60) / bpm
        this.drums.trigger({
          voice: event.voice,
          velocity: event.velocity,
          atTimeSec: timeSec,
        })
      }
    }

    const kind: StudioAuditionKind = isStandaloneClip
      ? 'library-clip'
      : isPlacedClip
        ? 'placed-clip'
        : isRegionTarget && target && target.kind !== 'clip'
          ? target.kind
          : 'arrangement'

    return {
      playing: true,
      currentBeat,
      currentMeasure: currentBeat / beatsPerMeasure,
      kind,
      region: isArrangementRegion
        ? { startMeasure: loopStartBeat / beatsPerMeasure, lengthMeasures: loopLengthBeats / beatsPerMeasure }
        : null,
    }
  }

  // Schedule non-player synth and backing drum lanes aligned with an active Traversal section
  scheduleTraversalWindow({
    runId,
    sectionId,
    sectionStartBeat,
    sectionTotalBeats,
    currentBeat,
    horizonBeat,
    bpm,
    beatToAudioTime,
  }: TraversalScheduleParams): void {
    if (!this.project || !this.compiled) {
      return
    }
    const phase = this.phaseById.get(sectionId)
    if (!phase) {
      return
    }

    const beatsPerMeasure = this.compiled.beatsPerMeasure
    const phaseStartBeat = phase.startMeasure * beatsPerMeasure
    const phraseBeats = Math.max(beatsPerMeasure, phase.lengthMeasures * beatsPerMeasure)
    const phaseEndBeat = phaseStartBeat + phraseBeats
    const repeatCount = Math.max(1, Math.round(sectionTotalBeats / phraseBeats))

    const audibleIds = this.computeAudibleInstrumentIds(this.project.instruments)
    const instById = new Map(this.project.instruments.map((i) => [i.id, i]))

    for (let rep = 0; rep < repeatCount; rep += 1) {
      const repOffsetBeats = rep * phraseBeats

      // Schedule all audible synth notes inside this phase
      for (const event of this.compiled.synthEvents) {
        if (
          !audibleIds.has(event.instrumentId) ||
          event.beat < phaseStartBeat - 1e-5 ||
          event.beat >= phaseEndBeat - 1e-5
        ) {
          continue
        }
        const targetBeat =
          sectionStartBeat + repOffsetBeats + (event.beat - phaseStartBeat)
        if (targetBeat < currentBeat - 0.12 || targetBeat > horizonBeat) {
          continue
        }
        const key = `trav-${runId}-r${rep}-${event.id}`
        if (this.scheduledTraversalKeys.has(key)) {
          continue
        }
        this.scheduledTraversalKeys.add(key)
        this.scheduleSynthNote({
          instrument: instById.get(event.instrumentId),
          midiNote: event.midiNote,
          velocity: event.velocity,
          startTimeSec: beatToAudioTime(targetBeat),
          durationSec: (event.durationBeats * 60) / bpm,
          songBeat: event.beat,
          bpm,
        })
      }

      // Schedule non-player backing drum hits inside this phase
      for (const event of this.compiled.drumEvents) {
        if (
          event.role === 'player' ||
          !audibleIds.has(event.instrumentId) ||
          event.beat < phaseStartBeat - 1e-5 ||
          event.beat >= phaseEndBeat - 1e-5
        ) {
          continue
        }
        const targetBeat =
          sectionStartBeat + repOffsetBeats + (event.beat - phaseStartBeat)
        if (targetBeat < currentBeat - 0.12 || targetBeat > horizonBeat) {
          continue
        }
        const key = `trav-d-${runId}-r${rep}-${event.id}`
        if (this.scheduledTraversalKeys.has(key)) {
          continue
        }
        this.scheduledTraversalKeys.add(key)
        this.drums.trigger({
          voice: event.voice,
          velocity: event.velocity * 0.72,
          atTimeSec: beatToAudioTime(targetBeat),
        })
      }
    }
  }

  private scheduleSynthNote({
    instrument,
    midiNote,
    velocity,
    startTimeSec,
    durationSec,
    songBeat,
    bpm,
  }: {
    readonly instrument: SongInstrument | undefined
    readonly midiNote: number
    readonly velocity: number
    readonly startTimeSec: number
    readonly durationSec: number
    readonly songBeat: number
    readonly bpm: number
  }): void {
    if (!instrument) {
      return
    }
    const engine = this.synthEngines.get(instrument.id)
    if (!engine) {
      return
    }
    const basePatch: AvSynthPatch =
      instrument.patch ?? DEFAULT_AV_SYNTH_PRESETS[0]
    const controllerEvents = this.controllerEventsByInst.get(instrument.id) ?? []
    const evaluatedPatch =
      controllerEvents.length > 0
        ? evaluatePatchAtBeat({ basePatch, events: controllerEvents, beat: songBeat })
        : basePatch

    engine.setBpm(bpm)
    engine.setPatch(evaluatedPatch)
    engine.scheduleNote({
      midiNote,
      velocity,
      startTimeSec,
      durationSec,
    })
    this.visuals.enqueueNote({
      instrumentId: instrument.id,
      midiNote,
      velocity,
      startTimeSec,
      durationSec,
      patch: evaluatedPatch,
    })
  }

  private computeAudibleInstrumentIds(
    instruments: readonly SongInstrument[],
  ): Set<string> {
    const anySolo = instruments.some((inst) => inst.solo)
    const audible = new Set<string>()
    for (const inst of instruments) {
      if (anySolo) {
        if (inst.solo && !inst.muted) {
          audible.add(inst.id)
        }
      } else if (!inst.muted) {
        audible.add(inst.id)
      }
    }
    return audible
  }
}
