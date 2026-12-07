import {
  buildPartIsolationLadder,
  buildPhraseChunkLadder,
  type MeasureChunk,
  type SectionInstrumentStream,
  type SongSection,
} from '../../music-core'
import type { HandLock } from './types'

export interface PracticeStep {
  readonly label: string
  // Full (unfiltered) section or chunk slice; hand filtering is applied via activeParts
  readonly section: SongSection
  readonly activeParts: readonly string[] | null
  readonly chunk: MeasureChunk | null
}

export function findPlayerStream({
  section,
  instrumentId,
}: {
  readonly section: SongSection
  readonly instrumentId?: string
}): SectionInstrumentStream | undefined {
  return section.instrumentStreams?.find(
    (stream) =>
      (instrumentId ? stream.instrumentId === instrumentId : stream.role === 'player') &&
      stream.performanceClass !== 'drums' &&
      (stream.pitched?.length ?? 0) > 0,
  )
}

function availableParts(stream: SectionInstrumentStream | undefined): Set<string> {
  const parts = new Set<string>()
  for (const note of stream?.pitched ?? []) {
    if (note.role !== 'boss' && note.part) {
      parts.add(note.part)
    }
  }
  return parts
}

function fullStep(section: SongSection): PracticeStep {
  return { label: 'Both Hands', section, activeParts: null, chunk: null }
}

// Build the ordered step plan for one section: hand ladder then combined, or a locked/combined single step
export function buildSectionPlan({
  section,
  instrumentId,
  handLock,
  partIsolation,
}: {
  readonly section: SongSection
  readonly instrumentId?: string
  readonly handLock: HandLock | null
  readonly partIsolation: boolean
}): PracticeStep[] {
  const parts = availableParts(findPlayerStream({ section, instrumentId }))

  // Manual hand lock: a single step, ignoring locks for parts the section lacks
  if (handLock && handLock !== 'both' && parts.has(handLock)) {
    const label = handLock === 'left' ? 'Left Hand' : 'Right Hand'
    return [{ label, section, activeParts: [handLock], chunk: null }]
  }
  if (handLock || !partIsolation) {
    return [fullStep(section)]
  }

  // Adaptive hand isolation ladder, finishing with both hands together
  const ladder = buildPartIsolationLadder(section).filter(
    (step) => (step.activeParts?.length ?? 0) > 0,
  )
  const steps: PracticeStep[] = ladder.map((step) => ({
    label: step.label,
    section,
    activeParts: step.activeParts ?? null,
    chunk: null,
  }))
  return [...steps, fullStep(section)]
}

// Split a failing step into shorter phrase chunks that keep the step's hand filter
export function buildChunkSteps({
  step,
  chunkMeasures,
  beatsPerMeasure,
}: {
  readonly step: PracticeStep
  readonly chunkMeasures: number
  readonly beatsPerMeasure: number
}): PracticeStep[] {
  return buildPhraseChunkLadder({
    section: step.section,
    chunkMeasures,
    beatsPerMeasure,
    baseLabel: step.label,
  }).map((chunkStep) => ({
    label: chunkStep.label,
    section: chunkStep.section,
    activeParts: step.activeParts,
    chunk: chunkStep.chunk ?? null,
  }))
}
