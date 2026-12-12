import type { DrumVoice } from '../../music-core'
import type { DashSectionSlice } from '../../song'
import type {
  DashDrumEncounter,
  DashDrumEncounterKind,
  DashFlubKind,
  DashHazardSegment,
  DashOutlineTarget,
  DashRunnerActionKind,
} from './dashTypes'

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

// Vertical world bounds (in Three.js Y units) for melody pitch mapping
export const DASH_MIN_Y = 0.85
export const DASH_MAX_Y = 3.35
export const DASH_CEILING_MARGIN = 1.35
export const DASH_FLOOR_MARGIN = 0.75

// Format MIDI pitch (e.g. 60 -> "C4") for dashed springboard outline labels
export function midiNoteToLabel(midiNote: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midiNote)))
  const name = NOTE_NAMES[clamped % 12]
  const octave = Math.floor(clamped / 12) - 1
  return `${name}${octave}`
}

// Compute a comfortable [minMidi, maxMidi] range across a song's melody notes
export function computeDashPitchRange(
  melodyNotes: readonly { readonly midiNote: number }[],
): { readonly minMidi: number; readonly maxMidi: number } {
  if (melodyNotes.length === 0) {
    return { minMidi: 60, maxMidi: 72 }
  }
  let minMidi = Infinity
  let maxMidi = -Infinity
  for (const note of melodyNotes) {
    if (note.midiNote < minMidi) {
      minMidi = note.midiNote
    }
    if (note.midiNote > maxMidi) {
      maxMidi = note.midiNote
    }
  }
  if (maxMidi - minMidi < 7) {
    const mid = (minMidi + maxMidi) / 2
    minMidi = Math.floor(mid - 3.5)
    maxMidi = Math.ceil(mid + 3.5)
  }
  return { minMidi, maxMidi }
}

// Map a MIDI pitch linearly into Dash world elevation Y
export function pitchToDashY({
  midiNote,
  minMidi,
  maxMidi,
}: {
  readonly midiNote: number
  readonly minMidi: number
  readonly maxMidi: number
}): number {
  const span = Math.max(1, maxMidi - minMidi)
  const norm = (midiNote - minMidi) / span
  return DASH_MIN_Y + norm * (DASH_MAX_Y - DASH_MIN_Y)
}

// Map a Dash drum voice to its obstacle encounter kind (kick=wall, snare=nasty, hat=falling)
export function dashEncounterForVoice(voice: DrumVoice): DashDrumEncounterKind | null {
  if (voice === 'kick') {
    return 'wall'
  } else if (voice === 'snare') {
    return 'nasty'
  } else if (voice === 'hihat-closed' || voice === 'hihat-open') {
    return 'falling'
  }
  return null
}

export function actionForEncounter(kind: DashDrumEncounterKind): DashRunnerActionKind {
  if (kind === 'wall') {
    return 'kick'
  } else if (kind === 'nasty') {
    return 'smash'
  }
  return 'hardhat'
}

export function flubForEncounter(kind: DashDrumEncounterKind): DashFlubKind {
  if (kind === 'wall') {
    return 'wall-bonk'
  } else if (kind === 'nasty') {
    return 'nasty-bonk'
  }
  return 'head-bonk'
}

// Sample the beat-locked Runner elevation Y along parabolic springboard arcs between outlines
export function sampleDashRunnerY({
  localBeat,
  outlines,
}: {
  readonly localBeat: number
  readonly outlines: readonly DashOutlineTarget[]
}): number {
  if (outlines.length === 0) {
    return DASH_MIN_Y + 0.5
  }
  const first = outlines[0]
  if (localBeat <= first.beat) {
    return first.y
  }
  const last = outlines[outlines.length - 1]
  if (localBeat >= last.beat) {
    return last.y
  }

  for (let i = 0; i < outlines.length - 1; i += 1) {
    const a = outlines[i]
    const b = outlines[i + 1]
    if (localBeat >= a.beat && localBeat <= b.beat) {
      const span = Math.max(0.05, b.beat - a.beat)
      const t = (localBeat - a.beat) / span
      const linearY = a.y + (b.y - a.y) * t
      const arcHeight = Math.min(0.95, 0.35 + span * 0.22)
      return linearY + 4 * t * (1 - t) * arcHeight
    }
  }
  return last.y
}

// Build outlines, drum encounters, and hazard corridor slices for one Dash section
export function buildDashSectionGeometry({
  section,
  sectionIndex,
  pitchRange,
}: {
  readonly section: DashSectionSlice
  readonly sectionIndex: number
  readonly pitchRange: { readonly minMidi: number; readonly maxMidi: number }
}): {
  readonly outlines: DashOutlineTarget[]
  readonly encounters: DashDrumEncounter[]
  readonly hazards: DashHazardSegment[]
} {
  const outlines: DashOutlineTarget[] = section.melodyEvents.map((ev) => ({
    id: ev.id,
    beat: ev.beat,
    durationBeats: ev.durationBeats,
    midiNote: ev.midiNote,
    label: midiNoteToLabel(ev.midiNote),
    y: pitchToDashY({
      midiNote: ev.midiNote,
      minMidi: pitchRange.minMidi,
      maxMidi: pitchRange.maxMidi,
    }),
    status: 'upcoming',
  }))

  const encounters: DashDrumEncounter[] = []
  for (const ev of section.drumEvents) {
    const kind = dashEncounterForVoice(ev.voice)
    if (!kind) {
      continue
    }
    encounters.push({
      id: ev.id,
      beat: ev.beat,
      voice: ev.voice,
      kind,
      y: sampleDashRunnerY({ localBeat: ev.beat, outlines }),
      status: 'upcoming',
      clearedAgeSec: 0,
    })
  }

  // Build hazard corridor slices (floor spikes/pits + ceiling spikes hugging the safe arc)
  const hazards: DashHazardSegment[] = []
  const stepBeats = 1
  for (let beat = 0; beat < section.totalBeats; beat += stepBeats) {
    const sampleY = sampleDashRunnerY({
      localBeat: beat + stepBeats * 0.5,
      outlines,
    })
    hazards.push({
      id: `hz-${sectionIndex}-${beat}`,
      startBeat: beat,
      endBeat: Math.min(section.totalBeats, beat + stepBeats),
      floorY: Math.max(0.05, sampleY - DASH_FLOOR_MARGIN),
      ceilingY: sampleY + DASH_CEILING_MARGIN,
    })
  }

  return { outlines, encounters, hazards }
}
