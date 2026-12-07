import type {
  DrumVoice,
  ExpectedDrumNote,
  ExpectedPitchedNote,
  HarmonyChord,
  InstrumentPerformanceClass,
  SectionInstrumentStream,
  SongChart,
  SongSection,
} from '../music-core'
import { clampAvSynthPatch, type AvSynthPatch } from '../synth'
import {
  DEFAULT_CHORD_TEMPLATE,
  chordBlockToHarmonyChord,
  findActiveChordAtBeat,
  resolveChordDegreeToMidi,
} from './chords'
import type {
  AvSynthPatchOverride,
  ChordBlock,
  ClipPlacement,
  ControllerClip,
  PhaseBlock,
  SequencerClip,
  SongClip,
  SongInstrument,
  SongInstrumentRole,
  SongProject,
} from './types'

export interface CompiledSynthEvent {
  readonly id: string
  readonly instrumentId: string
  readonly beat: number
  readonly durationBeats: number
  readonly midiNote: number
  readonly velocity: number
  readonly part?: string
}

export interface CompiledDrumEvent {
  readonly id: string
  readonly instrumentId: string
  readonly role: SongInstrumentRole
  readonly beat: number
  readonly voice: DrumVoice
  readonly velocity: number
  readonly accent?: boolean
}

export interface CompiledControllerEvent {
  readonly id: string
  readonly instrumentId: string
  readonly beat: number
  readonly rampBeats: number
  readonly override: AvSynthPatchOverride
}

export interface CompiledSong {
  readonly projectId: string
  readonly bpm: number
  readonly beatsPerMeasure: number
  readonly totalMeasures: number
  readonly totalBeats: number
  readonly synthEvents: readonly CompiledSynthEvent[]
  readonly drumEvents: readonly CompiledDrumEvent[]
  readonly controllerEvents: readonly CompiledControllerEvent[]
  readonly chords: readonly HarmonyChord[]
}

const EPSILON = 1e-6

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

// Merge a partial AvSynthPatchOverride onto a base patch and clamp all ranges
export function applyPatchOverride({
  base,
  override,
}: {
  readonly base: AvSynthPatch
  readonly override: AvSynthPatchOverride
}): AvSynthPatch {
  return clampAvSynthPatch({
    ...base,
    gain: override.gain ?? base.gain,
    osc: { ...base.osc, ...override.osc },
    filter: { ...base.filter, ...override.filter },
    env: { ...base.env, ...override.env },
    lfo: { ...base.lfo, ...override.lfo },
    visual: { ...base.visual, ...override.visual },
  })
}

// Interpolate continuous numeric parameters between two patches while applying target discrete settings
export function interpolatePatch({
  from,
  to,
  t,
}: {
  readonly from: AvSynthPatch
  readonly to: AvSynthPatch
  readonly t: number
}): AvSynthPatch {
  const clampedT = Math.max(0, Math.min(1, t))
  return clampAvSynthPatch({
    ...to,
    gain: lerp(from.gain, to.gain, clampedT),
    osc: {
      ...to.osc,
      detuneCents: lerp(from.osc.detuneCents, to.osc.detuneCents, clampedT),
      subLevel: lerp(from.osc.subLevel, to.osc.subLevel, clampedT),
    },
    filter: {
      ...to.filter,
      cutoffHz: lerp(from.filter.cutoffHz, to.filter.cutoffHz, clampedT),
      resonance: lerp(from.filter.resonance, to.filter.resonance, clampedT),
      envAmountHz: lerp(from.filter.envAmountHz, to.filter.envAmountHz, clampedT),
    },
    env: {
      attackSec: lerp(from.env.attackSec, to.env.attackSec, clampedT),
      decaySec: lerp(from.env.decaySec, to.env.decaySec, clampedT),
      sustain: lerp(from.env.sustain, to.env.sustain, clampedT),
      releaseSec: lerp(from.env.releaseSec, to.env.releaseSec, clampedT),
    },
    lfo: {
      ...to.lfo,
      rateHz: lerp(from.lfo.rateHz, to.lfo.rateHz, clampedT),
      depth: lerp(from.lfo.depth, to.lfo.depth, clampedT),
    },
    visual: {
      ...to.visual,
      hueBase: lerp(from.visual.hueBase, to.visual.hueBase, clampedT),
      hueSpread: lerp(from.visual.hueSpread, to.visual.hueSpread, clampedT),
      scale: lerp(from.visual.scale, to.visual.scale, clampedT),
      trailLength: lerp(from.visual.trailLength, to.visual.trailLength, clampedT),
    },
  })
}

// Deterministically evaluate an instrument's active AvSynthPatch at any global beat
export function evaluatePatchAtBeat({
  basePatch,
  events,
  beat,
}: {
  readonly basePatch: AvSynthPatch
  readonly events: readonly CompiledControllerEvent[]
  readonly beat: number
}): AvSynthPatch {
  let current = clampAvSynthPatch(basePatch)
  for (const event of events) {
    if (event.beat > beat + EPSILON) {
      break
    }
    const target = applyPatchOverride({ base: current, override: event.override })
    if (event.rampBeats <= 0 || beat >= event.beat + event.rampBeats) {
      current = target
    } else {
      const progress = (beat - event.beat) / event.rampBeats
      current = interpolatePatch({ from: current, to: target, t: progress })
    }
  }
  return current
}

// Expand one looping sequencer clip placement into compiled drum or synth events
function expandSequencerPlacement({
  placement,
  clip,
  instrument,
  chordLane,
  beatsPerMeasure,
  synthOut,
  drumOut,
}: {
  readonly placement: ClipPlacement
  readonly clip: SequencerClip
  readonly instrument: SongInstrument
  readonly chordLane: readonly ChordBlock[]
  readonly beatsPerMeasure: number
  readonly synthOut: CompiledSynthEvent[]
  readonly drumOut: CompiledDrumEvent[]
}): void {
  const clipBeats = Math.max(beatsPerMeasure, clip.lengthMeasures * beatsPerMeasure)
  const startBeat = placement.startMeasure * beatsPerMeasure
  const endBeat = (placement.startMeasure + placement.lengthMeasures) * beatsPerMeasure
  const transpose = placement.transposeSemitones ?? 0

  // Repeat clip contents across the full placement length
  let cycleIndex = 0
  for (let loopBeat = startBeat; loopBeat < endBeat - EPSILON; loopBeat += clipBeats) {
    if (clip.kind === 'drum-grid') {
      for (const note of clip.notes) {
        const beat = loopBeat + note.beat
        if (beat >= endBeat - EPSILON) {
          continue
        }
        drumOut.push({
          id: `${placement.id}-c${cycleIndex}-${note.id}`,
          instrumentId: instrument.id,
          role: instrument.role,
          beat,
          voice: note.voice,
          velocity: note.velocity,
          accent: note.accent,
        })
      }
    } else if (clip.kind === 'piano-roll') {
      for (const note of clip.notes) {
        const beat = loopBeat + note.beat
        if (beat >= endBeat - EPSILON) {
          continue
        }
        const durationBeats = Math.min(note.durationBeats, endBeat - beat)
        synthOut.push({
          id: `${placement.id}-c${cycleIndex}-${note.id}`,
          instrumentId: instrument.id,
          beat,
          durationBeats: Math.max(0.125, durationBeats),
          midiNote: Math.max(21, Math.min(108, note.midiNote + transpose)),
          velocity: note.velocity,
          ...(note.part !== undefined ? { part: note.part } : {}),
        })
      }
    } else if (clip.kind === 'arpeggiator') {
      for (const note of clip.notes) {
        const beat = loopBeat + note.beat
        if (beat >= endBeat - EPSILON) {
          continue
        }
        const activeChord =
          findActiveChordAtBeat({ chordLane, beat, beatsPerMeasure }) ??
          DEFAULT_CHORD_TEMPLATE
        const midiNote = resolveChordDegreeToMidi({
          chord: activeChord,
          degree: note.degree,
          octaveOffset: note.octaveOffset,
          transposeSemitones: transpose,
        })
        const durationBeats = Math.min(note.durationBeats, endBeat - beat)
        synthOut.push({
          id: `${placement.id}-c${cycleIndex}-${note.id}`,
          instrumentId: instrument.id,
          beat,
          durationBeats: Math.max(0.125, durationBeats),
          midiNote,
          velocity: note.velocity,
          ...(note.part !== undefined ? { part: note.part } : {}),
        })
      }
    }
    cycleIndex += 1
  }
}

// Compile all lanes and looping clip placements in a SongProject into beat-sorted playback events
export function compileSongProject(project: SongProject): CompiledSong {
  const beatsPerMeasure = project.beatsPerMeasure || 4
  const clipById = new Map<string, SongClip>(
    project.clips.map((clip) => [clip.id, clip]),
  )
  const instrumentById = new Map<string, SongInstrument>(
    project.instruments.map((inst) => [inst.id, inst]),
  )

  const synthEvents: CompiledSynthEvent[] = []
  const drumEvents: CompiledDrumEvent[] = []
  const controllerEvents: CompiledControllerEvent[] = []

  // Expand every track's sequencer and controller clip placements
  for (const track of project.tracks) {
    const instrument = instrumentById.get(track.instrumentId)
    if (!instrument) {
      continue
    }

    for (const placement of track.sequencerClips) {
      const clip = clipById.get(placement.clipId)
      if (!clip || clip.kind === 'controller') {
        continue
      }
      expandSequencerPlacement({
        placement,
        clip,
        instrument,
        chordLane: project.chordLane,
        beatsPerMeasure,
        synthOut: synthEvents,
        drumOut: drumEvents,
      })
    }

    for (const placement of track.controllerClips) {
      const clip = clipById.get(placement.clipId)
      if (!clip || clip.kind !== 'controller') {
        continue
      }
      expandControllerPlacement({
        placementStart: placement.startMeasure,
        placementLength: placement.lengthMeasures,
        placementId: placement.id,
        clip,
        instrumentId: instrument.id,
        beatsPerMeasure,
        out: controllerEvents,
      })
    }
  }

  // Sort all compiled event streams chronologically
  synthEvents.sort((a, b) => a.beat - b.beat)
  drumEvents.sort((a, b) => a.beat - b.beat)
  controllerEvents.sort((a, b) => a.beat - b.beat)

  const chords = [...project.chordLane]
    .sort((a, b) => a.startMeasure - b.startMeasure)
    .map((block) => chordBlockToHarmonyChord({ block, beatsPerMeasure }))

  return {
    projectId: project.id,
    bpm: project.bpm,
    beatsPerMeasure,
    totalMeasures: project.totalMeasures,
    totalBeats: project.totalMeasures * beatsPerMeasure,
    synthEvents,
    drumEvents,
    controllerEvents,
    chords,
  }
}

function expandControllerPlacement({
  placementStart,
  placementLength,
  placementId,
  clip,
  instrumentId,
  beatsPerMeasure,
  out,
}: {
  readonly placementStart: number
  readonly placementLength: number
  readonly placementId: string
  readonly clip: ControllerClip
  readonly instrumentId: string
  readonly beatsPerMeasure: number
  readonly out: CompiledControllerEvent[]
}): void {
  const clipBeats = Math.max(beatsPerMeasure, clip.lengthMeasures * beatsPerMeasure)
  const startBeat = placementStart * beatsPerMeasure
  const endBeat = (placementStart + placementLength) * beatsPerMeasure
  let cycleIndex = 0
  for (let loopBeat = startBeat; loopBeat < endBeat - EPSILON; loopBeat += clipBeats) {
    out.push({
      id: `${placementId}-ctrl-${cycleIndex}`,
      instrumentId,
      beat: loopBeat,
      rampBeats: Math.max(0, clip.rampBeats),
      override: clip.override,
    })
    cycleIndex += 1
  }
}

// Slice and rebase chord blocks overlapping a phase's measure span into HarmonyChord entries
export function buildPhaseChords({
  chordLane,
  phase,
  beatsPerMeasure,
  duplicateForResponse,
}: {
  readonly chordLane: readonly ChordBlock[]
  readonly phase: PhaseBlock
  readonly beatsPerMeasure: number
  readonly duplicateForResponse: boolean
}): HarmonyChord[] {
  const phaseStartBeat = phase.startMeasure * beatsPerMeasure
  const phraseBeats = phase.lengthMeasures * beatsPerMeasure
  const phaseEndBeat = phaseStartBeat + phraseBeats

  const baseChords: HarmonyChord[] = []
  for (const block of chordLane) {
    const blockStart = block.startMeasure * beatsPerMeasure
    const blockEnd = (block.startMeasure + block.lengthMeasures) * beatsPerMeasure
    const overlapStart = Math.max(phaseStartBeat, blockStart)
    const overlapEnd = Math.min(phaseEndBeat, blockEnd)
    if (overlapEnd <= overlapStart + EPSILON) {
      continue
    }
    const base = chordBlockToHarmonyChord({ block, beatsPerMeasure })
    baseChords.push({
      ...base,
      id: `${phase.id}-${block.id}`,
      beat: overlapStart - phaseStartBeat,
      durationBeats: overlapEnd - overlapStart,
    })
  }

  // Fallback to a single default chord when the chord lane has a gap
  if (baseChords.length === 0) {
    baseChords.push({
      id: `${phase.id}-default-chord`,
      beat: 0,
      durationBeats: phraseBeats,
      symbol: DEFAULT_CHORD_TEMPLATE.symbol,
      midiNotes: [
        DEFAULT_CHORD_TEMPLATE.rootMidi - 12,
        ...DEFAULT_CHORD_TEMPLATE.intervals.map(
          (i) => DEFAULT_CHORD_TEMPLATE.rootMidi + i,
        ),
      ],
      color: DEFAULT_CHORD_TEMPLATE.color,
    })
  }

  baseChords.sort((a, b) => a.beat - b.beat)
  if (!duplicateForResponse) {
    return baseChords
  }

  // Mirror chords into the echo half of a call-and-response phase
  const echoed = baseChords.map((chord) => ({
    ...chord,
    id: `${chord.id}-echo`,
    beat: chord.beat + phraseBeats,
  }))
  return [...baseChords, ...echoed]
}

const POLYPHONIC_NAME_PATTERN = /piano|keys|keyboard|chord|pad|organ|poly/i
const MONOPHONIC_NAME_PATTERN = /bass|lead|melody|mono|solo/i

// Determine an instrument's performance class from explicit metadata, compiled polyphony, or name hints
export function resolveInstrumentPerformanceClass({
  instrument,
  synthEvents = [],
}: {
  readonly instrument: Pick<SongInstrument, 'id' | 'kind' | 'name' | 'performanceClass'>
  readonly synthEvents?: readonly CompiledSynthEvent[]
}): InstrumentPerformanceClass {
  if (instrument.performanceClass) {
    return instrument.performanceClass
  } else if (instrument.kind === 'drums') {
    return 'drums'
  }

  // Inspect compiled events for simultaneous attacks or multi-part tags (e.g. left/right hands)
  const instEvents = synthEvents.filter((event) => event.instrumentId === instrument.id)
  const parts = new Set<string>()
  for (let i = 0; i < instEvents.length; i += 1) {
    const event = instEvents[i]
    if (event.part) {
      parts.add(event.part)
      if (parts.size > 1) {
        return 'polyphonic'
      }
    }
    if (i > 0 && Math.abs(event.beat - instEvents[i - 1].beat) <= EPSILON) {
      return 'polyphonic'
    }
  }

  if (POLYPHONIC_NAME_PATTERN.test(instrument.name)) {
    return 'polyphonic'
  } else if (MONOPHONIC_NAME_PATTERN.test(instrument.name)) {
    return 'monophonic'
  }
  return 'polyphonic'
}

// Resolve whether an instrument is cast as an active player or ambient world track for a phase
function resolvePhaseRole({
  instrument,
  phase,
}: {
  readonly instrument: SongInstrument
  readonly phase: PhaseBlock
}): { readonly role: 'player' | 'ambient'; readonly modeRole?: string } {
  if (!phase.casting) {
    return { role: instrument.role === 'player' ? 'player' : 'ambient' }
  }
  const member = phase.casting.members.find((m) => m.instrumentId === instrument.id)
  if (!member) {
    return { role: 'ambient' }
  }
  return { role: member.role, modeRole: member.modeRole }
}

// Slice and rebase drum events for one phase, mirroring into boss + player halves for call-response
function buildPhaseDrumNotes({
  events,
  phaseId,
  startBeat,
  phraseBeats,
  isCallResponse,
  isPlayer,
}: {
  readonly events: readonly CompiledDrumEvent[]
  readonly phaseId: string
  readonly startBeat: number
  readonly phraseBeats: number
  readonly isCallResponse: boolean
  readonly isPlayer: boolean
}): ExpectedDrumNote[] {
  const out: ExpectedDrumNote[] = []
  events.forEach((event, idx) => {
    const relBeat = Math.max(0, event.beat - startBeat)
    if (isCallResponse) {
      out.push({
        id: `${phaseId}-${isPlayer ? 'boss' : 'amb'}-${idx + 1}`,
        beat: relBeat,
        voice: event.voice,
        role: isPlayer ? 'boss' : 'player',
        accent: event.accent,
      })
      out.push({
        id: `${phaseId}-${isPlayer ? 'echo' : 'amb-echo'}-${idx + 1}`,
        beat: phraseBeats + relBeat,
        voice: event.voice,
        role: 'player',
        accent: event.accent,
      })
    } else {
      out.push({
        id: `${phaseId}-n-${idx + 1}`,
        beat: relBeat,
        voice: event.voice,
        role: 'player',
        accent: event.accent,
      })
    }
  })
  return out.sort((a, b) => a.beat - b.beat)
}

// Slice and rebase pitched synth events for one phase, preserving duration, velocity, and part tags
function buildPhasePitchedNotes({
  events,
  phaseId,
  startBeat,
  phraseBeats,
  isCallResponse,
  isPlayer,
}: {
  readonly events: readonly CompiledSynthEvent[]
  readonly phaseId: string
  readonly startBeat: number
  readonly phraseBeats: number
  readonly isCallResponse: boolean
  readonly isPlayer: boolean
}): ExpectedPitchedNote[] {
  const out: ExpectedPitchedNote[] = []
  events.forEach((event, idx) => {
    const relBeat = Math.max(0, event.beat - startBeat)
    const partField = event.part !== undefined ? { part: event.part } : {}
    if (isCallResponse) {
      out.push({
        id: `${phaseId}-${isPlayer ? 'boss' : 'amb'}-p-${idx + 1}`,
        beat: relBeat,
        durationBeats: event.durationBeats,
        midiNote: event.midiNote,
        velocity: event.velocity,
        role: isPlayer ? 'boss' : 'player',
        ...partField,
      })
      out.push({
        id: `${phaseId}-${isPlayer ? 'echo' : 'amb-echo'}-p-${idx + 1}`,
        beat: phraseBeats + relBeat,
        durationBeats: event.durationBeats,
        midiNote: event.midiNote,
        velocity: event.velocity,
        role: 'player',
        ...partField,
      })
    } else {
      out.push({
        id: `${phaseId}-p-${idx + 1}`,
        beat: relBeat,
        durationBeats: event.durationBeats,
        midiNote: event.midiNote,
        velocity: event.velocity,
        role: 'player',
        ...partField,
      })
    }
  })
  return out.sort((a, b) => a.beat - b.beat || a.midiNote - b.midiNote)
}

// Compile a SongProject into a playable SongChart whose sections match its Phase lane
export function compileSongToChart(project: SongProject): SongChart {
  const compiled = compileSongProject(project)
  const beatsPerMeasure = compiled.beatsPerMeasure

  const phases: readonly PhaseBlock[] =
    project.phaseLane.length > 0
      ? [...project.phaseLane].sort((a, b) => a.startMeasure - b.startMeasure)
      : [
          {
            id: 'default-phase',
            startMeasure: 0,
            lengthMeasures: Math.max(1, project.totalMeasures),
            title: project.title,
            kind: 'platformer',
            intensity: 1,
            passThreshold: 0.7,
          },
        ]

  // Precompute performance classes once per instrument using full compiled synth events
  const performanceClassById = new Map<string, InstrumentPerformanceClass>(
    project.instruments.map((instrument) => [
      instrument.id,
      resolveInstrumentPerformanceClass({
        instrument,
        synthEvents: compiled.synthEvents,
      }),
    ]),
  )

  // Convert each PhaseBlock into a SongSection with player drums, chords, and lossless streams
  const sections: SongSection[] = phases.map((phase, index) => {
    const startBeat = phase.startMeasure * beatsPerMeasure
    const phraseBeats = phase.lengthMeasures * beatsPerMeasure
    const endBeat = startBeat + phraseBeats
    const isCallResponse = phase.kind === 'call-response'

    const phaseDrums = compiled.drumEvents.filter(
      (event) => event.beat >= startBeat - EPSILON && event.beat < endBeat - EPSILON,
    )
    const phaseSynths = compiled.synthEvents.filter(
      (event) => event.beat >= startBeat - EPSILON && event.beat < endBeat - EPSILON,
    )

    // Build lossless per-instrument streams and identify active player drum tracks
    const playerDrumInstrumentIds = new Set<string>()
    const instrumentStreams: SectionInstrumentStream[] = project.instruments.map((instrument) => {
      const { role, modeRole } = resolvePhaseRole({ instrument, phase })
      const isPlayer = role === 'player'
      const performanceClass =
        performanceClassById.get(instrument.id) ??
        resolveInstrumentPerformanceClass({ instrument })

      if (instrument.kind === 'drums') {
        if (isPlayer) {
          playerDrumInstrumentIds.add(instrument.id)
        }
        const instDrums = phaseDrums.filter((e) => e.instrumentId === instrument.id)
        return {
          instrumentId: instrument.id,
          instrumentName: instrument.name,
          performanceClass,
          role,
          ...(modeRole !== undefined ? { modeRole } : {}),
          drums: buildPhaseDrumNotes({
            events: instDrums,
            phaseId: `${phase.id}-${instrument.id}`,
            startBeat,
            phraseBeats,
            isCallResponse,
            isPlayer,
          }),
        }
      }

      const instSynths = phaseSynths.filter((e) => e.instrumentId === instrument.id)
      return {
        instrumentId: instrument.id,
        instrumentName: instrument.name,
        performanceClass,
        role,
        ...(modeRole !== undefined ? { modeRole } : {}),
        pitched: buildPhasePitchedNotes({
          events: instSynths,
          phaseId: `${phase.id}-${instrument.id}`,
          startBeat,
          phraseBeats,
          isCallResponse,
          isPlayer,
        }),
      }
    })

    // Populate top-level expectedDrums from active player drum tracks for backwards compatibility
    const phasePlayerDrums = phaseDrums.filter((event) =>
      playerDrumInstrumentIds.has(event.instrumentId),
    )
    const expectedDrums = buildPhaseDrumNotes({
      events: phasePlayerDrums,
      phaseId: phase.id,
      startBeat,
      phraseBeats,
      isCallResponse,
      isPlayer: true,
    })

    const measures = isCallResponse
      ? phase.lengthMeasures * 2
      : phase.lengthMeasures

    return {
      id: phase.id,
      index,
      title: phase.title,
      group: phase.group,
      boss: phase.boss,
      kind: isCallResponse ? 'call-response' : 'groove',
      mode: phase.casting?.mode ?? phase.kind,
      measures,
      phraseMeasures: phase.lengthMeasures,
      totalBeats: measures * beatsPerMeasure,
      passThreshold: phase.passThreshold,
      intensity: phase.intensity,
      expectedDrums,
      chords: buildPhaseChords({
        chordLane: project.chordLane,
        phase,
        beatsPerMeasure,
        duplicateForResponse: isCallResponse,
      }),
      instrumentStreams,
    }
  })

  return {
    id: project.id,
    title: project.title,
    description: project.description,
    mode: 'traversal',
    defaultBpm: project.bpm,
    beatsPerMeasure,
    minBeatSpacing: 0.5,
    sections,
  }
}
