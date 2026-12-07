import type { DrumVoice } from './events'
import type { ExpectedDrumNote, HarmonyChord } from './fixtures'
import type {
  ExpectedPitchedNote,
  SectionInstrumentStream,
  SongSection,
} from './songCharts'

export type AdaptiveAxis = 'part' | 'chunk' | 'tempo'

export interface MeasureChunk {
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly chunkIndex: number
  readonly totalChunks: number
}

export interface TempoScalingConfig {
  readonly minScale: number
  readonly stepDown: number
  readonly stepUp: number
  readonly minBpm?: number
}

export const DEFAULT_TEMPO_SCALING_CONFIG: TempoScalingConfig = {
  minScale: 0.65,
  stepDown: 0.1,
  stepUp: 0.1,
  minBpm: 40,
}

export interface AdaptiveMasteryConfig {
  readonly enablePhraseChunking?: boolean
  readonly chunkFailThreshold?: number
  readonly chunkMeasures?: number
  readonly enableTempoScaling?: boolean
  readonly tempoFailThreshold?: number
  readonly tempoConfig?: Partial<TempoScalingConfig>
}

export interface IsolationProgress {
  readonly stepIndex: number
  readonly totalSteps: number
  readonly label: string
  readonly activeVoices: readonly DrumVoice[]
  readonly activeParts?: readonly string[]
  readonly chunk?: MeasureChunk
  readonly tempoScale?: number
}

export interface IsolationStep extends IsolationProgress {
  readonly section: SongSection
  readonly backingDrums: readonly ExpectedDrumNote[]
}

const EPSILON = 1e-6

// Pedagogical voice order: foundation first, then timekeeping hats, then accents
const VOICE_PRIORITY: readonly DrumVoice[] = [
  'kick',
  'snare',
  'hihat-closed',
  'hihat-open',
  'crash',
  'ride',
  'tom-high',
  'tom-mid',
  'tom-low',
]

const VOICE_LABELS: Record<DrumVoice, string> = {
  kick: 'Kick',
  snare: 'Snare',
  'hihat-closed': 'Hi-Hat',
  'hihat-open': 'Open Hat',
  crash: 'Crash',
  ride: 'Ride',
  'tom-high': 'High Tom',
  'tom-mid': 'Mid Tom',
  'tom-low': 'Low Tom',
}

// Format a human-readable label for a voice subset, collapsing closed+open hat to "Hi-Hat"
export function formatVoiceSubsetLabel(voices: readonly DrumVoice[]): string {
  const labels: string[] = []
  let hasHatLabel = false
  for (const voice of voices) {
    if (voice === 'hihat-closed' || voice === 'hihat-open') {
      if (!hasHatLabel) {
        labels.push('Hi-Hat')
        hasHatLabel = true
      }
    } else {
      labels.push(VOICE_LABELS[voice])
    }
  }
  return labels.join(' + ')
}

// Choose ordered voice subsets to practice before weaving back into the full section
function planVoiceSubsets(presentVoices: readonly DrumVoice[]): DrumVoice[][] {
  const present = new Set(presentVoices)
  const hasKick = present.has('kick')
  const hasSnare = present.has('snare')
  const hats = presentVoices.filter((v) => v === 'hihat-closed' || v === 'hihat-open')
  const others = presentVoices.filter(
    (v) => v !== 'kick' && v !== 'snare' && v !== 'hihat-closed' && v !== 'hihat-open',
  )

  const candidates: DrumVoice[][] = []

  // Standard groove ladder: kick -> kick+snare -> hat -> hat+kick -> (kick+snare+hat if accents exist)
  if (hasKick && hasSnare && hats.length > 0) {
    candidates.push(['kick'])
    candidates.push(['kick', 'snare'])
    candidates.push([...hats])
    candidates.push([...hats, 'kick'])
    if (others.length > 0) {
      candidates.push(['kick', 'snare', ...hats])
    }
  } else if (hasKick && hasSnare) {
    candidates.push(['kick'])
    if (others.length > 0) {
      candidates.push(['kick', 'snare'])
    }
  } else if (hasKick && hats.length > 0) {
    candidates.push(['kick'])
    candidates.push([...hats])
    if (others.length > 0) {
      candidates.push(['kick', ...hats])
    }
  } else {
    // General fallback: build incrementally from the highest-priority voice
    for (let count = 1; count < presentVoices.length; count += 1) {
      candidates.push(presentVoices.slice(0, count))
    }
  }

  // Deduplicate subsets and exclude any subset that already equals the full voice set
  const fullKey = [...presentVoices].sort().join(',')
  const seen = new Set<string>([fullKey])
  const unique: DrumVoice[][] = []
  for (const subset of candidates) {
    const key = [...subset].sort().join(',')
    if (subset.length > 0 && !seen.has(key)) {
      seen.add(key)
      unique.push(subset)
    }
  }
  return unique
}

// Derive an isolation ladder for multi-voice groove and call-response boss sections
export function buildIsolationLadder(section: SongSection): IsolationStep[] {
  const playerNotes = section.expectedDrums.filter((note) => note.role !== 'boss')
  const presentSet = new Set(playerNotes.map((note) => note.voice))
  const presentVoices = VOICE_PRIORITY.filter((voice) => presentSet.has(voice))
  if (presentVoices.length < 2) {
    return []
  }

  const isCallResponse = section.kind === 'call-response'
  const subsets = planVoiceSubsets(presentVoices)
  return subsets.map((activeVoices, stepIndex) => {
    const activeSet = new Set(activeVoices)
    const expectedDrums: ExpectedDrumNote[] = []
    const backingDrums: ExpectedDrumNote[] = []

    for (const note of section.expectedDrums) {
      if (isCallResponse) {
        // In call-response, isolate both boss call and player echo to the active voices
        if (activeSet.has(note.voice)) {
          expectedDrums.push(note)
        }
      } else if (activeSet.has(note.voice)) {
        expectedDrums.push(note)
      } else {
        backingDrums.push(note)
      }
    }

    const label = formatVoiceSubsetLabel(activeVoices)
    return {
      stepIndex,
      totalSteps: subsets.length,
      activeVoices,
      label,
      backingDrums,
      section: {
        ...section,
        expectedDrums,
      },
    }
  })
}

const PART_LABELS: Record<string, string> = {
  left: 'Left Hand',
  right: 'Right Hand',
}

function formatPartLabel(part: string): string {
  const known = PART_LABELS[part.toLowerCase()]
  if (known) {
    return known
  }
  return part.charAt(0).toUpperCase() + part.slice(1)
}

function orderParts(parts: readonly string[]): string[] {
  const priority = (part: string): number => {
    const lower = part.toLowerCase()
    if (lower === 'left') {
      return 0
    } else if (lower === 'right') {
      return 1
    }
    return 2
  }
  return [...parts].sort((a, b) => priority(a) - priority(b))
}

// Derive a hand/part isolation ladder (e.g. Left Hand -> Right Hand -> combined) for pitched sections
export function buildPitchedPartLadder({
  section,
  instrumentId,
}: {
  readonly section: SongSection
  readonly instrumentId?: string
}): IsolationStep[] {
  const streams = section.instrumentStreams
  if (!streams || streams.length === 0) {
    return []
  }

  const targetStream = instrumentId
    ? streams.find((s) => s.instrumentId === instrumentId && s.pitched)
    : streams.find((s) => s.role === 'player' && s.pitched && s.pitched.length > 0)
  if (!targetStream || !targetStream.pitched) {
    return []
  }

  const partSet = new Set<string>()
  for (const note of targetStream.pitched) {
    if (note.role !== 'boss' && note.part) {
      partSet.add(note.part)
    }
  }
  if (partSet.size < 2) {
    return []
  }

  const orderedParts = orderParts(Array.from(partSet))
  return orderedParts.map((part, stepIndex) => {
    const filteredStreams: SectionInstrumentStream[] = streams.map((stream) => {
      if (stream.instrumentId !== targetStream.instrumentId || !stream.pitched) {
        return stream
      }
      return {
        ...stream,
        pitched: stream.pitched.filter((note) => note.part === part),
      }
    })

    return {
      stepIndex,
      totalSteps: orderedParts.length,
      activeVoices: [],
      activeParts: [part],
      label: formatPartLabel(part),
      backingDrums: [],
      section: {
        ...section,
        instrumentStreams: filteredStreams,
      },
    }
  })
}

// Unified part/layer isolation ladder: drum voice subsets for drum sections, hand/part subsets for pitched
export function buildPartIsolationLadder(section: SongSection): IsolationStep[] {
  const drumLadder = buildIsolationLadder(section)
  if (drumLadder.length > 0) {
    return drumLadder
  }
  return buildPitchedPartLadder({ section })
}

// Slice a drum note list to [startBeat, endBeat) and rebase beats to 0 (with call-response mirroring)
function sliceDrumNotes({
  notes,
  startBeat,
  chunkBeats,
  phraseBeats,
  isCallResponse,
}: {
  readonly notes: readonly ExpectedDrumNote[]
  readonly startBeat: number
  readonly chunkBeats: number
  readonly phraseBeats: number
  readonly isCallResponse: boolean
}): ExpectedDrumNote[] {
  const endBeat = startBeat + chunkBeats
  const out: ExpectedDrumNote[] = []

  for (const note of notes) {
    if (isCallResponse) {
      if (note.beat >= startBeat - EPSILON && note.beat < endBeat - EPSILON) {
        out.push({ ...note, beat: Math.max(0, note.beat - startBeat) })
      } else if (
        note.beat >= phraseBeats + startBeat - EPSILON &&
        note.beat < phraseBeats + endBeat - EPSILON
      ) {
        out.push({
          ...note,
          beat: chunkBeats + Math.max(0, note.beat - (phraseBeats + startBeat)),
        })
      }
    } else if (note.beat >= startBeat - EPSILON && note.beat < endBeat - EPSILON) {
      out.push({ ...note, beat: Math.max(0, note.beat - startBeat) })
    }
  }
  return out.sort((a, b) => a.beat - b.beat)
}

// Slice a pitched note list to [startBeat, endBeat) and rebase beats to 0 (with call-response mirroring)
function slicePitchedNotes({
  notes,
  startBeat,
  chunkBeats,
  phraseBeats,
  isCallResponse,
}: {
  readonly notes: readonly ExpectedPitchedNote[]
  readonly startBeat: number
  readonly chunkBeats: number
  readonly phraseBeats: number
  readonly isCallResponse: boolean
}): ExpectedPitchedNote[] {
  const endBeat = startBeat + chunkBeats
  const out: ExpectedPitchedNote[] = []

  for (const note of notes) {
    if (isCallResponse) {
      if (note.beat >= startBeat - EPSILON && note.beat < endBeat - EPSILON) {
        const relBeat = Math.max(0, note.beat - startBeat)
        out.push({
          ...note,
          beat: relBeat,
          durationBeats: Math.min(note.durationBeats, chunkBeats - relBeat),
        })
      } else if (
        note.beat >= phraseBeats + startBeat - EPSILON &&
        note.beat < phraseBeats + endBeat - EPSILON
      ) {
        const relBeat = Math.max(0, note.beat - (phraseBeats + startBeat))
        out.push({
          ...note,
          beat: chunkBeats + relBeat,
          durationBeats: Math.min(note.durationBeats, chunkBeats - relBeat),
        })
      }
    } else if (note.beat >= startBeat - EPSILON && note.beat < endBeat - EPSILON) {
      const relBeat = Math.max(0, note.beat - startBeat)
      out.push({
        ...note,
        beat: relBeat,
        durationBeats: Math.min(note.durationBeats, chunkBeats - relBeat),
      })
    }
  }
  return out.sort((a, b) => a.beat - b.beat || a.midiNote - b.midiNote)
}

// Slice chords overlapping [startBeat, endBeat) and rebase beats to 0
function sliceChords({
  chords,
  startBeat,
  chunkBeats,
  phraseBeats,
  isCallResponse,
}: {
  readonly chords: readonly HarmonyChord[]
  readonly startBeat: number
  readonly chunkBeats: number
  readonly phraseBeats: number
  readonly isCallResponse: boolean
}): HarmonyChord[] {
  const endBeat = startBeat + chunkBeats
  const base: HarmonyChord[] = []

  for (const chord of chords) {
    const chordEnd = chord.beat + chord.durationBeats
    const overlapStart = Math.max(startBeat, chord.beat)
    const overlapEnd = Math.min(endBeat, chordEnd)
    if (overlapEnd <= overlapStart + EPSILON) {
      continue
    }
    base.push({
      ...chord,
      beat: overlapStart - startBeat,
      durationBeats: overlapEnd - overlapStart,
    })
  }

  if (!isCallResponse) {
    return base
  }
  const echo: HarmonyChord[] = []
  const echoStart = phraseBeats + startBeat
  const echoEnd = echoStart + chunkBeats
  for (const chord of chords) {
    const chordEnd = chord.beat + chord.durationBeats
    const overlapStart = Math.max(echoStart, chord.beat)
    const overlapEnd = Math.min(echoEnd, chordEnd)
    if (overlapEnd <= overlapStart + EPSILON) {
      continue
    }
    echo.push({
      ...chord,
      beat: chunkBeats + (overlapStart - echoStart),
      durationBeats: overlapEnd - overlapStart,
    })
  }
  return [...base, ...echo]
}

// Slice any drum or pitched SongSection down to a contiguous measure chunk starting at beat 0
export function sliceSectionToMeasureChunk({
  section,
  startMeasure,
  lengthMeasures,
  beatsPerMeasure = 4,
}: {
  readonly section: SongSection
  readonly startMeasure: number
  readonly lengthMeasures: number
  readonly beatsPerMeasure?: number
}): SongSection {
  const isCallResponse = section.kind === 'call-response'
  const phraseBeats = section.phraseMeasures * beatsPerMeasure
  const startBeat = startMeasure * beatsPerMeasure
  const chunkBeats = lengthMeasures * beatsPerMeasure

  const expectedDrums = sliceDrumNotes({
    notes: section.expectedDrums,
    startBeat,
    chunkBeats,
    phraseBeats,
    isCallResponse,
  })

  const instrumentStreams = section.instrumentStreams?.map((stream) => ({
    ...stream,
    ...(stream.drums
      ? {
          drums: sliceDrumNotes({
            notes: stream.drums,
            startBeat,
            chunkBeats,
            phraseBeats,
            isCallResponse,
          }),
        }
      : {}),
    ...(stream.pitched
      ? {
          pitched: slicePitchedNotes({
            notes: stream.pitched,
            startBeat,
            chunkBeats,
            phraseBeats,
            isCallResponse,
          }),
        }
      : {}),
  }))

  const chords = sliceChords({
    chords: section.chords,
    startBeat,
    chunkBeats,
    phraseBeats,
    isCallResponse,
  })

  const measures = isCallResponse ? lengthMeasures * 2 : lengthMeasures
  return {
    ...section,
    measures,
    phraseMeasures: lengthMeasures,
    totalBeats: measures * beatsPerMeasure,
    expectedDrums,
    chords,
    ...(instrumentStreams ? { instrumentStreams } : {}),
  }
}

// Split a multi-measure section (or isolated step) into sequential shorter measure chunks
export function buildPhraseChunkLadder({
  section,
  chunkMeasures = 1,
  beatsPerMeasure = 4,
  backingDrums = [],
  baseLabel,
  activeVoices = [],
  activeParts,
}: {
  readonly section: SongSection
  readonly chunkMeasures?: number
  readonly beatsPerMeasure?: number
  readonly backingDrums?: readonly ExpectedDrumNote[]
  readonly baseLabel?: string
  readonly activeVoices?: readonly DrumVoice[]
  readonly activeParts?: readonly string[]
}): IsolationStep[] {
  const safeChunk = Math.max(1, Math.floor(chunkMeasures))
  if (section.phraseMeasures <= safeChunk) {
    return []
  }

  const chunkRanges: { startMeasure: number; lengthMeasures: number }[] = []
  for (let m = 0; m < section.phraseMeasures; m += safeChunk) {
    chunkRanges.push({
      startMeasure: m,
      lengthMeasures: Math.min(safeChunk, section.phraseMeasures - m),
    })
  }

  const isCallResponse = section.kind === 'call-response'
  const phraseBeats = section.phraseMeasures * beatsPerMeasure

  return chunkRanges.map((range, chunkIndex) => {
    const startBar = range.startMeasure + 1
    const endBar = range.startMeasure + range.lengthMeasures
    const barLabel =
      range.lengthMeasures === 1 ? `Bar ${startBar}` : `Bars ${startBar}–${endBar}`
    const label = baseLabel ? `${baseLabel} · ${barLabel}` : barLabel
    const chunkedSection = sliceSectionToMeasureChunk({
      section,
      startMeasure: range.startMeasure,
      lengthMeasures: range.lengthMeasures,
      beatsPerMeasure,
    })
    const chunkedBacking =
      backingDrums.length > 0
        ? sliceDrumNotes({
            notes: backingDrums,
            startBeat: range.startMeasure * beatsPerMeasure,
            chunkBeats: range.lengthMeasures * beatsPerMeasure,
            phraseBeats,
            isCallResponse,
          })
        : []

    return {
      stepIndex: chunkIndex,
      totalSteps: chunkRanges.length,
      label,
      activeVoices,
      ...(activeParts ? { activeParts } : {}),
      chunk: {
        startMeasure: range.startMeasure,
        lengthMeasures: range.lengthMeasures,
        chunkIndex,
        totalChunks: chunkRanges.length,
      },
      backingDrums: chunkedBacking,
      section: chunkedSection,
    }
  })
}

function roundScale(value: number): number {
  return Math.round(value * 100) / 100
}

// Step tempo scale downward on repeated failure, clamped to config.minScale
export function stepTempoScaleDown({
  currentScale,
  config = DEFAULT_TEMPO_SCALING_CONFIG,
}: {
  readonly currentScale: number
  readonly config?: Partial<TempoScalingConfig>
}): number {
  const minScale = config.minScale ?? DEFAULT_TEMPO_SCALING_CONFIG.minScale
  const stepDown = config.stepDown ?? DEFAULT_TEMPO_SCALING_CONFIG.stepDown
  return roundScale(Math.max(minScale, currentScale - stepDown))
}

// Step tempo scale back up toward 1.0 as practice steps pass
export function stepTempoScaleUp({
  currentScale,
  config = DEFAULT_TEMPO_SCALING_CONFIG,
}: {
  readonly currentScale: number
  readonly config?: Partial<TempoScalingConfig>
}): number {
  const stepUp = config.stepUp ?? DEFAULT_TEMPO_SCALING_CONFIG.stepUp
  return roundScale(Math.min(1, currentScale + stepUp))
}

// Compute the effective BPM for an attempt from target BPM and adaptive tempo scale
export function computeEffectiveBpm({
  targetBpm,
  tempoScale,
  minBpm = DEFAULT_TEMPO_SCALING_CONFIG.minBpm ?? 40,
}: {
  readonly targetBpm: number
  readonly tempoScale: number
  readonly minBpm?: number
}): number {
  return Math.max(minBpm, Math.round(targetBpm * tempoScale))
}
