import type { SongClip } from '../../song'

export type CustomClipKind = 'drum-grid' | 'arpeggiator' | 'piano-roll' | 'controller'

// Build a small starter clip of the given kind for the Clip Library "+" buttons
export function createCustomClip(kind: CustomClipKind): SongClip {
  const id = `custom-${kind}-${Date.now().toString(36)}`
  let nextClip: SongClip
  if (kind === 'drum-grid') {
    nextClip = {
      id,
      name: 'Custom Beat',
      kind: 'drum-grid',
      lengthMeasures: 1,
      color: '#ff5a3c',
      notes: [
        { id: `${id}-1`, beat: 0, voice: 'kick', velocity: 0.9, accent: true },
        { id: `${id}-2`, beat: 1, voice: 'snare', velocity: 0.85, accent: true },
        { id: `${id}-3`, beat: 2, voice: 'kick', velocity: 0.88 },
        { id: `${id}-4`, beat: 3, voice: 'snare', velocity: 0.85, accent: true },
      ],
    }
  } else if (kind === 'arpeggiator') {
    nextClip = {
      id,
      name: 'Custom Arp',
      kind: 'arpeggiator',
      lengthMeasures: 1,
      color: '#22d3ee',
      notes: [
        { id: `${id}-1`, beat: 0, durationBeats: 0.45, degree: 0, octaveOffset: 0, velocity: 0.8 },
        { id: `${id}-2`, beat: 1, durationBeats: 0.45, degree: 1, octaveOffset: 0, velocity: 0.75 },
        { id: `${id}-3`, beat: 2, durationBeats: 0.45, degree: 2, octaveOffset: 0, velocity: 0.8 },
        { id: `${id}-4`, beat: 3, durationBeats: 0.45, degree: 1, octaveOffset: 0, velocity: 0.75 },
      ],
    }
  } else if (kind === 'piano-roll') {
    nextClip = {
      id,
      name: 'Custom Piano Roll',
      kind: 'piano-roll',
      lengthMeasures: 1,
      color: '#34d399',
      notes: [
        { id: `${id}-1`, beat: 0, durationBeats: 0.9, midiNote: 60, velocity: 0.8 },
        { id: `${id}-2`, beat: 2, durationBeats: 0.9, midiNote: 64, velocity: 0.8 },
      ],
    }
  } else {
    nextClip = {
      id,
      name: 'Custom Sweep',
      kind: 'controller',
      lengthMeasures: 1,
      color: '#facc15',
      rampBeats: 4,
      override: { filter: { cutoffHz: 4800 } },
    }
  }
  return nextClip
}
