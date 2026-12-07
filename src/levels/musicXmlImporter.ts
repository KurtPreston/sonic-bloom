import { parseChordSymbol } from '../song/keys'
import type {
  ChordBlock,
  PianoRollClip,
  PianoRollNote,
  SongInstrument,
  SongProject,
} from '../song/types'
import { synthesizeLeftHandFromChords } from './leftHandVoicing'
import { childText, childrenNamed, firstChild, parseXml, type XmlNode } from './xml'

export const DEFAULT_IMPORT_BPM = 100

export interface MusicXmlImportOptions {
  readonly id?: string
  readonly title?: string
  readonly description?: string
  readonly defaultBpm?: number
  // Synthesize left-hand voicings from <harmony> chords when no staff-2 notes exist (default true)
  readonly synthesizeLeftHand?: boolean
}

const STEP_TO_PC: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

// MusicXML <kind> values mapped to the chord-symbol suffixes understood by parseChordSymbol
const KIND_TO_SUFFIX: Readonly<Record<string, string>> = {
  major: '',
  minor: 'm',
  augmented: 'aug',
  diminished: 'dim',
  dominant: '7',
  'major-seventh': 'maj7',
  'minor-seventh': 'm7',
  'diminished-seventh': 'dim7',
  'half-diminished': 'm7b5',
  'major-minor': 'mMaj7',
  'suspended-second': 'sus2',
  'suspended-fourth': 'sus4',
}

const ACCIDENTAL_TEXT: Readonly<Record<number, string>> = { '-1': 'b', 0: '', 1: '#' }

interface ParsedHarmony {
  readonly symbol: string
  readonly beat: number
}

interface ImportState {
  divisions: number
  beatsPerMeasure: number
  bpm: number | undefined
  readonly notes: PianoRollNote[]
  readonly harmonies: ParsedHarmony[]
  // Open ties keyed by staff + pitch so the sounding note can be extended
  readonly openTies: Map<string, PianoRollNote>
}

function numberOr(value: string | undefined, fallback: number): number {
  const parsed = value === undefined ? NaN : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function pitchToMidi(pitch: XmlNode): number | null {
  const step = childText(pitch, 'step')
  const octave = childText(pitch, 'octave')
  if (step === undefined || octave === undefined || STEP_TO_PC[step] === undefined) {
    return null
  }
  const alter = Math.round(numberOr(childText(pitch, 'alter'), 0))
  return (Number(octave) + 1) * 12 + STEP_TO_PC[step] + alter
}

// Convert a <harmony> element into a chord symbol parseChordSymbol understands (null if unsupported)
export function harmonyToSymbol(harmony: XmlNode): string | null {
  const root = firstChild(harmony, 'root')
  const kind = firstChild(harmony, 'kind')
  const step = root ? childText(root, 'root-step') : undefined
  if (!root || !kind || !step) {
    return null
  }
  const alter = Math.round(numberOr(childText(root, 'root-alter'), 0))
  const suffix = KIND_TO_SUFFIX[kind.text.trim()] ?? ''
  const symbol = `${step}${ACCIDENTAL_TEXT[alter] ?? ''}${suffix}`
  return parseChordSymbol(symbol) ? symbol : `${step}${ACCIDENTAL_TEXT[alter] ?? ''}`
}

// Read <attributes> (divisions, time signature, key is ignored)
function readAttributes(node: XmlNode, state: ImportState): void {
  state.divisions = numberOr(childText(node, 'divisions'), state.divisions)
  const time = firstChild(node, 'time')
  if (time) {
    const beats = numberOr(childText(time, 'beats'), 4)
    const beatType = numberOr(childText(time, 'beat-type'), 4)
    // Measure length expressed in quarter-note beats (6/8 -> 3)
    state.beatsPerMeasure = (beats * 4) / beatType
  }
}

function readTempo(node: XmlNode, state: ImportState): void {
  const tempo = node.attrs.tempo
  if (tempo !== undefined && state.bpm === undefined && Number(tempo) > 0) {
    state.bpm = Number(tempo)
  }
}

// Add a sounding note, merging it into an open tie when applicable
function addNote(note: XmlNode, beat: number, state: ImportState): void {
  const pitch = firstChild(note, 'pitch')
  const midi = pitch ? pitchToMidi(pitch) : null
  if (midi === null) {
    return
  }
  const durationBeats = numberOr(childText(note, 'duration'), 0) / state.divisions
  const staff = numberOr(childText(note, 'staff'), 1)
  const ties = childrenNamed(note, 'tie').map((tie) => tie.attrs.type)
  const key = `${staff}:${midi}`
  const open = state.openTies.get(key)

  // Continuation of a tied note: extend the earlier note instead of adding a new one
  if (open && ties.includes('stop') && open.beat + open.durationBeats === beat) {
    const extended = { ...open, durationBeats: open.durationBeats + durationBeats }
    state.notes[state.notes.indexOf(open)] = extended
    state.openTies.delete(key)
    if (ties.includes('start')) {
      state.openTies.set(key, extended)
    }
    return
  }
  const created: PianoRollNote = {
    id: `n-${state.notes.length + 1}`,
    beat,
    durationBeats,
    midiNote: midi,
    velocity: 0.8,
    part: staff === 2 ? 'left' : 'right',
  }
  state.notes.push(created)
  if (ties.includes('start')) {
    state.openTies.set(key, created)
  }
}

// Walk one <measure>, tracking the cursor through notes, chords, backup and forward
function readMeasure(measure: XmlNode, measureIndex: number, state: ImportState): void {
  let cursor = 0
  let lastStart = 0
  for (const child of measure.children) {
    const base = measureIndex * state.beatsPerMeasure
    if (child.name === 'attributes') {
      readAttributes(child, state)
    } else if (child.name === 'direction') {
      const sound = firstChild(child, 'sound')
      if (sound) {
        readTempo(sound, state)
      }
    } else if (child.name === 'sound') {
      readTempo(child, state)
    } else if (child.name === 'harmony') {
      const symbol = harmonyToSymbol(child)
      if (symbol) {
        const offset = numberOr(childText(child, 'offset'), 0) / state.divisions
        state.harmonies.push({ symbol, beat: base + cursor + offset })
      }
    } else if (child.name === 'backup') {
      cursor -= numberOr(childText(child, 'duration'), 0) / state.divisions
    } else if (child.name === 'forward') {
      cursor += numberOr(childText(child, 'duration'), 0) / state.divisions
    } else if (child.name === 'note') {
      const isChordTone = Boolean(firstChild(child, 'chord'))
      const start = isChordTone ? lastStart : cursor
      if (!firstChild(child, 'rest') && !firstChild(child, 'grace')) {
        addNote(child, base + start, state)
      }
      if (!isChordTone && !firstChild(child, 'grace')) {
        lastStart = cursor
        cursor += numberOr(childText(child, 'duration'), 0) / state.divisions
      }
    }
  }
}

function buildChordLane(harmonies: readonly ParsedHarmony[], state: ImportState, total: number): ChordBlock[] {
  const bpm = state.beatsPerMeasure
  const sorted = [...harmonies].sort((a, b) => a.beat - b.beat)
  return sorted.map((harmony, index) => {
    const endBeat = sorted[index + 1]?.beat ?? total * bpm
    const template = parseChordSymbol(harmony.symbol)
    return {
      id: `chord-${index + 1}`,
      startMeasure: harmony.beat / bpm,
      lengthMeasures: Math.max(0.25, (endBeat - harmony.beat) / bpm),
      symbol: harmony.symbol,
      rootMidi: template?.rootMidi ?? 60,
      intervals: template?.intervals ?? [0, 4, 7],
      color: template?.color ?? '#34d399',
    }
  })
}

function buildClip(hand: 'left' | 'right', notes: PianoRollNote[], measures: number): PianoRollClip {
  const isLeft = hand === 'left'
  return {
    id: `clip-${hand}`,
    name: isLeft ? 'Left Hand' : 'Right Hand',
    kind: 'piano-roll',
    lengthMeasures: measures,
    color: isLeft ? '#38bdf8' : '#f59e0b',
    notes,
  }
}

// Parse MusicXML text (uncompressed score-partwise) into a polyphonic SongProject
export function importMusicXml(xml: string, options: MusicXmlImportOptions = {}): SongProject {
  const root = parseXml(xml)
  if (root.name !== 'score-partwise') {
    throw new Error(`Unsupported MusicXML root <${root.name}>; expected <score-partwise>`)
  }
  const state: ImportState = {
    divisions: 1,
    beatsPerMeasure: 4,
    bpm: undefined,
    notes: [],
    harmonies: [],
    openTies: new Map(),
  }

  // Parse every part; measure indices restart per part so parts overlay one another
  let totalMeasures = 0
  for (const part of childrenNamed(root, 'part')) {
    const measures = childrenNamed(part, 'measure')
    measures.forEach((measure, index) => readMeasure(measure, index, state))
    totalMeasures = Math.max(totalMeasures, measures.length)
  }
  totalMeasures = Math.max(1, totalMeasures)

  // Assemble chord lane and hands, synthesizing a left hand for lead sheets
  const chordLane = buildChordLane(state.harmonies, state, totalMeasures)
  const rightNotes = state.notes.filter((note) => note.part !== 'left')
  let leftNotes = state.notes.filter((note) => note.part === 'left')
  if (leftNotes.length === 0 && chordLane.length > 0 && options.synthesizeLeftHand !== false) {
    leftNotes = synthesizeLeftHandFromChords({ chordLane, beatsPerMeasure: state.beatsPerMeasure })
  }

  const workTitle = childText(firstChild(root, 'work') ?? root, 'work-title')
  const title = options.title ?? workTitle ?? 'Imported MusicXML'
  const id = options.id ?? `musicxml-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  const hands: PianoRollClip[] = []
  if (rightNotes.length > 0) {
    hands.push(buildClip('right', rightNotes, totalMeasures))
  }
  if (leftNotes.length > 0) {
    hands.push(buildClip('left', leftNotes, totalMeasures))
  }
  const instrument: SongInstrument = {
    id: 'piano',
    name: 'Piano',
    kind: 'synth',
    performanceClass: 'polyphonic',
    role: 'player',
    muted: false,
    solo: false,
    color: '#f59e0b',
  }

  return {
    id,
    title,
    description: options.description ?? `Imported from MusicXML: ${title}`,
    bpm: state.bpm ?? options.defaultBpm ?? DEFAULT_IMPORT_BPM,
    beatsPerMeasure: state.beatsPerMeasure,
    totalMeasures,
    instruments: [instrument],
    clips: hands,
    phaseLane: [
      {
        id: 'phase-1',
        startMeasure: 0,
        lengthMeasures: totalMeasures,
        title,
        kind: 'platformer',
        intensity: 1,
        passThreshold: 0.7,
      },
    ],
    chordLane,
    tracks: [
      {
        instrumentId: 'piano',
        sequencerClips: hands.map((clip) => ({
          id: `place-${clip.id}`,
          clipId: clip.id,
          startMeasure: 0,
          lengthMeasures: totalMeasures,
        })),
        controllerClips: [],
      },
    ],
  }
}
