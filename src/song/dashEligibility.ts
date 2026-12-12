import type { ExpectedDrumNote, ExpectedPitchedNote, SongChart } from '../music-core'
import {
  compileSongProject,
  compileSongToChart,
  type CompiledDrumEvent,
  type CompiledSong,
  type CompiledSynthEvent,
} from './compiler'
import { loadUserSongs, REPO_STUDIO_SONGS } from './library'
import type { SongInstrument, SongProject } from './types'

const SIMULTANEOUS_BEAT_EPSILON = 1e-4

export interface DashSectionSlice {
  readonly id: string
  readonly index: number
  readonly title: string
  readonly startBeat: number
  readonly totalBeats: number
  readonly measures: number
  readonly drumEvents: readonly ExpectedDrumNote[]
  readonly melodyEvents: readonly ExpectedPitchedNote[]
}

export interface DashEligibleSong {
  readonly project: SongProject
  readonly compiled: CompiledSong
  readonly chart: SongChart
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

// Derive Dash sections from the shared compileSongToChart instrumentStreams so phase slicing stays single-source
function buildDashSections({
  chart,
  drumInstrumentId,
  melodyInstrumentId,
}: {
  readonly chart: SongChart
  readonly drumInstrumentId: string
  readonly melodyInstrumentId: string
}): DashSectionSlice[] {
  let runningStartBeat = 0
  return chart.sections.map((section) => {
    const startBeat = runningStartBeat
    runningStartBeat += section.totalBeats
    const streams = section.instrumentStreams ?? []
    const drumStream = streams.find((stream) => stream.instrumentId === drumInstrumentId)
    const melodyStream = streams.find((stream) => stream.instrumentId === melodyInstrumentId)

    return {
      id: section.id,
      index: section.index,
      title: section.title,
      startBeat,
      totalBeats: section.totalBeats,
      measures: section.measures,
      drumEvents: drumStream?.drums ?? [],
      melodyEvents: melodyStream?.pitched ?? [],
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

  const chart = compileSongToChart(project)
  const sections = buildDashSections({
    chart,
    drumInstrumentId: drumInstrument.id,
    melodyInstrumentId: bestMelody.inst.id,
  })

  return {
    project,
    compiled,
    chart,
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
