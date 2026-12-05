import type { ExpectedDrumNote, SongChart, SongSection } from '../music-core'
import { buildPhaseChords, compileSongProject, type CompiledDrumEvent } from './compiler'
import type { PhaseBlock, SongProject } from './types'

const EPSILON = 1e-6

export interface PreviewRegion {
  readonly startMeasure: number
  readonly lengthMeasures: number
}

// A stretch of the arrangement that becomes one preview section
interface PreviewSegment {
  readonly id: string
  readonly title: string
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly phase: PhaseBlock | null
}

// Split a region into phase-backed segments, filling gaps with empty interludes
function buildSegments({
  phases,
  regionStart,
  regionEnd,
}: {
  phases: readonly PhaseBlock[]
  regionStart: number
  regionEnd: number
}): PreviewSegment[] {
  const segments: PreviewSegment[] = []
  let cursor = regionStart
  const pushInterlude = (end: number) => {
    if (end > cursor) {
      segments.push({ id: `interlude-${cursor}`, title: 'Interlude', startMeasure: cursor, lengthMeasures: end - cursor, phase: null })
      cursor = end
    }
  }

  // Walk phases in order, clipping each to the region
  const sorted = [...phases].sort((a, b) => a.startMeasure - b.startMeasure)
  for (const phase of sorted) {
    const start = Math.max(phase.startMeasure, cursor)
    const end = Math.min(phase.startMeasure + phase.lengthMeasures, regionEnd)
    if (end <= start) {
      continue
    }
    pushInterlude(start)
    segments.push({ id: `${phase.id}@${start}`, title: phase.title, startMeasure: start, lengthMeasures: end - start, phase })
    cursor = end
  }
  pushInterlude(regionEnd)
  return segments
}

// Player notes inside a segment, positioned relative to its start
function segmentNotes({
  segment,
  drumEvents,
  beatsPerMeasure,
}: {
  segment: PreviewSegment
  drumEvents: readonly CompiledDrumEvent[]
  beatsPerMeasure: number
}): ExpectedDrumNote[] {
  if (!segment.phase) {
    return []
  }
  const startBeat = segment.startMeasure * beatsPerMeasure
  const endBeat = startBeat + segment.lengthMeasures * beatsPerMeasure
  return drumEvents
    .filter((event) => event.role === 'player' && event.beat >= startBeat - EPSILON && event.beat < endBeat - EPSILON)
    .map((event, idx) => ({
      id: `${segment.id}-n-${idx + 1}`,
      beat: Math.max(0, event.beat - startBeat),
      voice: event.voice,
      role: 'player' as const,
      accent: event.accent,
    }))
}

// Compile an arrangement-timed chart for the Studio preview: every section plays exactly
// as long as it does in the arrangement (no call-and-response doubling, no retries)
export function compileSongToPreviewChart(project: SongProject, region?: PreviewRegion): SongChart {
  const compiled = compileSongProject(project)
  const beatsPerMeasure = compiled.beatsPerMeasure
  const totalMeasures = Math.max(1, project.totalMeasures)
  const regionStart = Math.max(0, Math.min(region?.startMeasure ?? 0, totalMeasures - 1))
  const regionEnd = region ? Math.min(totalMeasures, regionStart + Math.max(1, region.lengthMeasures)) : totalMeasures

  // Turn each segment into a groove section the hero runs through in real time
  const segments = buildSegments({ phases: project.phaseLane, regionStart, regionEnd })
  const sections: SongSection[] = segments.map((segment, index) => ({
    id: segment.id,
    index,
    title: segment.title,
    group: segment.phase?.group,
    kind: 'groove',
    measures: segment.lengthMeasures,
    phraseMeasures: segment.lengthMeasures,
    totalBeats: segment.lengthMeasures * beatsPerMeasure,
    passThreshold: 0,
    intensity: segment.phase?.intensity ?? 1,
    expectedDrums: segmentNotes({ segment, drumEvents: compiled.drumEvents, beatsPerMeasure }),
    chords: buildPhaseChords({
      chordLane: project.chordLane,
      phase: {
        id: segment.id,
        startMeasure: segment.startMeasure,
        lengthMeasures: segment.lengthMeasures,
        title: segment.title,
        kind: 'platformer',
        intensity: segment.phase?.intensity ?? 1,
        passThreshold: 0,
      },
      beatsPerMeasure,
      duplicateForResponse: false,
    }),
  }))

  return {
    id: `${project.id}-preview`,
    title: project.title,
    description: project.description,
    mode: 'traversal',
    defaultBpm: project.bpm,
    beatsPerMeasure,
    minBeatSpacing: 0.5,
    sections,
  }
}
