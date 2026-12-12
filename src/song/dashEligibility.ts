import {
  compileSongProject,
  type CompiledDrumEvent,
  type CompiledSong,
  type CompiledSynthEvent,
} from './compiler'
import { loadUserSongs, REPO_STUDIO_SONGS } from './library'
import type { PhaseBlock, SongInstrument, SongProject } from './types'

const SIMULTANEOUS_BEAT_EPSILON = 1e-4

export interface DashSectionSlice {
  readonly id: string
  readonly index: number
  readonly title: string
  readonly startBeat: number
  readonly totalBeats: number
  readonly measures: number
  readonly drumEvents: readonly CompiledDrumEvent[]
  readonly melodyEvents: readonly CompiledSynthEvent[]
}

export interface DashEligibleSong {
  readonly project: SongProject
  readonly compiled: CompiledSong
  readonly drumInstrument: SongInstrument
  readonly melodyInstrument: SongInstrument
  readonly drumEvents: readonly CompiledDrumEvent[]
  readonly melodyEvents: readonly CompiledSynthEvent[]
  readonly backingSynthEvents: readonly CompiledSynthEvent[]
  readonly sections: readonly DashSectionSlice[]
}

// Check whether a synth event stream is strictly monophonic (no simultaneous distinct pitches)
export function isMonophonicEventStream(
  events: readonly CompiledSynthEvent[],
): boolean {
  if (events.length === 0) {
    return false
  }
  const sorted = [...events].sort((a, b) => a.beat - b.beat || a.midiNote - b.midiNote)
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1]
    const curr = sorted[i]
    if (
      Math.abs(curr.beat - prev.beat) < SIMULTANEOUS_BEAT_EPSILON &&
      curr.midiNote !== prev.midiNote
    ) {
      return false
    }
  }
  return true
}

// Score candidate monophonic synth instruments so lead/melody tracks are picked over bass/arps
function scoreMelodyCandidate(instrument: SongInstrument): number {
  let score = 0
  if (instrument.performanceClass === 'monophonic') {
    score += 100
  }
  if (instrument.role === 'player') {
    score += 40
  }
  const lower = `${instrument.id} ${instrument.name}`.toLowerCase()
  if (lower.includes('melody') || lower.includes('lead')) {
    score += 20
  } else if (lower.includes('bass')) {
    score -= 10
  }
  return score
}

function buildDashSections({
  project,
  compiled,
  drumEvents,
  melodyEvents,
}: {
  readonly project: SongProject
  readonly compiled: CompiledSong
  readonly drumEvents: readonly CompiledDrumEvent[]
  readonly melodyEvents: readonly CompiledSynthEvent[]
}): DashSectionSlice[] {
  const bpm = project.beatsPerMeasure
  const phaseBlocks: readonly PhaseBlock[] =
    project.phaseLane.length > 0
      ? [...project.phaseLane].sort((a, b) => a.startMeasure - b.startMeasure)
      : [
          {
            id: `${project.id}-phase-all`,
            startMeasure: 0,
            lengthMeasures: project.totalMeasures,
            title: project.title,
            kind: 'platformer',
            intensity: 1,
            passThreshold: 0.7,
          },
        ]

  return phaseBlocks.map((phase, index) => {
    const startBeat = phase.startMeasure * bpm
    const totalBeats = Math.max(1, phase.lengthMeasures) * bpm
    const endBeat = Math.min(compiled.totalBeats, startBeat + totalBeats)

    const sectionDrums = drumEvents
      .filter((event) => event.beat >= startBeat - 1e-6 && event.beat < endBeat - 1e-6)
      .map((event) => ({ ...event, beat: event.beat - startBeat }))

    const sectionMelody = melodyEvents
      .filter((event) => event.beat >= startBeat - 1e-6 && event.beat < endBeat - 1e-6)
      .map((event) => ({ ...event, beat: event.beat - startBeat }))

    return {
      id: phase.id,
      index,
      title: phase.title,
      startBeat,
      totalBeats: Math.max(1, endBeat - startBeat),
      measures: Math.max(1, phase.lengthMeasures),
      drumEvents: sectionDrums,
      melodyEvents: sectionMelody,
    }
  })
}

// Inspect a SongProject and extract its Dash-playable drum + monophonic melody tracks, or null
export function extractDashSong(project: SongProject): DashEligibleSong | null {
  const compiled = compileSongProject(project)

  // Find a non-muted drum instrument with compiled drum notes
  const drumCandidates = project.instruments.filter(
    (inst) =>
      inst.kind === 'drums' &&
      !inst.muted &&
      compiled.drumEvents.some((ev) => ev.instrumentId === inst.id),
  )
  const drumInstrument =
    drumCandidates.find((inst) => inst.role === 'player') ?? drumCandidates[0]
  if (!drumInstrument) {
    return null
  }

  // Find a non-muted monophonic synth instrument with compiled notes
  const synthCandidates = project.instruments
    .filter((inst) => inst.kind === 'synth' && !inst.muted)
    .map((inst) => {
      const events = compiled.synthEvents.filter((ev) => ev.instrumentId === inst.id)
      const isMono =
        inst.performanceClass === 'monophonic'
          ? events.length > 0 && isMonophonicEventStream(events)
          : inst.performanceClass !== 'polyphonic' && isMonophonicEventStream(events)
      return { inst, events, isMono }
    })
    .filter((candidate) => candidate.isMono)
    .sort((a, b) => scoreMelodyCandidate(b.inst) - scoreMelodyCandidate(a.inst))

  const bestMelody = synthCandidates[0]
  if (!bestMelody) {
    return null
  }

  const drumEvents = compiled.drumEvents.filter(
    (ev) => ev.instrumentId === drumInstrument.id,
  )
  const melodyEvents = bestMelody.events
  const backingSynthEvents = compiled.synthEvents.filter(
    (ev) => ev.instrumentId !== bestMelody.inst.id,
  )

  const sections = buildDashSections({
    project,
    compiled,
    drumEvents,
    melodyEvents,
  })

  return {
    project,
    compiled,
    drumInstrument,
    melodyInstrument: bestMelody.inst,
    drumEvents,
    melodyEvents,
    backingSynthEvents,
    sections,
  }
}

// Filter any collection of SongProjects to those eligible for Dash mode
export function filterDashEligibleSongs(
  projects: readonly SongProject[],
): DashEligibleSong[] {
  const eligible: DashEligibleSong[] = []
  for (const project of projects) {
    const extracted = extractDashSong(project)
    if (extracted) {
      eligible.push(extracted)
    }
  }
  return eligible
}

// Load all Dash-eligible songs from both built-in repo presets and user Studio songs
export function loadAllDashEligibleSongs(): DashEligibleSong[] {
  const seen = new Set<string>()
  const allProjects: SongProject[] = []
  for (const song of [...REPO_STUDIO_SONGS, ...loadUserSongs()]) {
    if (!seen.has(song.id)) {
      seen.add(song.id)
      allProjects.push(song)
    }
  }
  return filterDashEligibleSongs(allProjects)
}
