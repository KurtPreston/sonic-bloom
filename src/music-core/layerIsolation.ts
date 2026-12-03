import type { DrumVoice } from './events'
import type { ExpectedDrumNote } from './fixtures'
import type { SongSection } from './songCharts'

export interface IsolationProgress {
  readonly stepIndex: number
  readonly totalSteps: number
  readonly label: string
  readonly activeVoices: readonly DrumVoice[]
}

export interface IsolationStep extends IsolationProgress {
  readonly section: SongSection
  readonly backingDrums: readonly ExpectedDrumNote[]
}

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
