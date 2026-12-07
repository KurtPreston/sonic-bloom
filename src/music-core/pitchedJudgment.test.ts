import { describe, expect, it } from 'vitest'
import {
  MonophonicPitchedJudge,
  PolyphonicChordJudge,
  TIMING_WINDOW_PRESETS,
  groupNotesIntoChordClusters,
  msToBeats,
  type ExpectedPitchedNote,
} from './index'

describe('MonophonicPitchedJudge', () => {
  const bpm = 120 // 500ms per beat
  const melody: ExpectedPitchedNote[] = [
    { id: 'm1', beat: 0, durationBeats: 1, midiNote: 60, part: 'right', role: 'player' },
    { id: 'm2', beat: 1, durationBeats: 1, midiNote: 64, part: 'right', role: 'player' },
    { id: 'm3', beat: 2, durationBeats: 1, midiNote: 48, part: 'left', role: 'player' },
    { id: 'm-boss', beat: 3, durationBeats: 1, midiNote: 67, part: 'right', role: 'boss' },
  ]

  it('grades perfect, good, wrong-pitch extra, and missed notes deterministically', () => {
    const judge = new MonophonicPitchedJudge({
      expected: melody,
      loopBeats: 4,
      windows: TIMING_WINDOW_PRESETS.standard, // perfect: 45ms, good: 105ms
    })

    // Exact on-time pitch match -> perfect
    const hit1 = judge.evaluateNoteOn({ midiNote: 60, rawBeat: 0, bpm })
    expect(hit1.grade).toBe('perfect')
    expect(hit1.expectedId).toBe('m1')
    expect(hit1.timing).toBe('on-time')

    // Wrong pitch on beat 1 -> extra, leaving m2 unresolved so player can recover
    const wrong = judge.evaluateNoteOn({ midiNote: 65, rawBeat: 1, bpm })
    expect(wrong.grade).toBe('extra')

    // Recover with correct pitch 70ms late -> good
    const lateBeat = 1 + msToBeats(70, bpm)
    const hit2 = judge.evaluateNoteOn({ midiNote: 64, rawBeat: lateBeat, bpm })
    expect(hit2.grade).toBe('good')
    expect(hit2.timing).toBe('late')
    expect(hit2.expectedId).toBe('m2')

    // Advance past beat 2 + good window -> m3 misses, boss note m-boss is never judged
    const misses = judge.collectMisses(3.5, bpm)
    expect(misses).toHaveLength(1)
    expect(misses[0].expectedId).toBe('m3')
    expect(misses[0].grade).toBe('miss')
  })

  it('filters judged targets by activeParts', () => {
    const judge = new MonophonicPitchedJudge({
      expected: melody,
      loopBeats: 4,
      windows: TIMING_WINDOW_PRESETS.standard,
      activeParts: ['left'],
    })

    // Right-hand note at beat 0 is ignored (extra) when isolating left hand
    expect(judge.evaluateNoteOn({ midiNote: 60, rawBeat: 0, bpm }).grade).toBe('extra')

    // Left-hand note at beat 2 matches cleanly
    const lh = judge.evaluateNoteOn({ midiNote: 48, rawBeat: 2, bpm })
    expect(lh.grade).toBe('perfect')
    expect(lh.part).toBe('left')

    // No misses collected for right-hand notes
    expect(judge.collectMisses(3.9, bpm)).toEqual([])
  })
})

describe('PolyphonicChordJudge & groupNotesIntoChordClusters', () => {
  const bpm = 120 // 500ms per beat

  const twoHandNotes: ExpectedPitchedNote[] = [
    { id: 'lh-1', beat: 0, durationBeats: 2, midiNote: 48, part: 'left', role: 'player' },
    { id: 'rh-1', beat: 0, durationBeats: 1, midiNote: 60, part: 'right', role: 'player' },
    { id: 'rh-2', beat: 0, durationBeats: 1, midiNote: 64, part: 'right', role: 'player' },
    { id: 'rh-3', beat: 0, durationBeats: 1, midiNote: 67, part: 'right', role: 'player' },
    { id: 'rh-4', beat: 2, durationBeats: 1, midiNote: 69, part: 'right', role: 'player' },
  ]

  it('groups simultaneous notes into clusters and supports part filtering before clustering', () => {
    const combined = groupNotesIntoChordClusters({ notes: twoHandNotes })
    expect(combined).toHaveLength(2)
    expect(combined[0].midiNotes).toEqual([48, 60, 64, 67])
    expect(combined[1].midiNotes).toEqual([69])

    const leftOnly = groupNotesIntoChordClusters({
      notes: twoHandNotes,
      activeParts: ['left'],
    })
    expect(leftOnly).toHaveLength(1)
    expect(leftOnly[0].midiNotes).toEqual([48])

    const rightOnly = groupNotesIntoChordClusters({
      notes: twoHandNotes,
      activeParts: ['right'],
    })
    expect(rightOnly).toHaveLength(2)
    expect(rightOnly[0].midiNotes).toEqual([60, 64, 67])
  })

  it('accepts slightly rolled chords within chordRollMs and resolves when all notes arrive', () => {
    const clusters = groupNotesIntoChordClusters({
      notes: twoHandNotes,
      activeParts: ['right'],
    })
    const judge = new PolyphonicChordJudge({
      clusters,
      loopBeats: 4,
      windows: TIMING_WINDOW_PRESETS.generous, // perfect: 70ms, good: 145ms
      chordRollMs: 50,
    })

    // Roll C4 (-10ms), E4 (+10ms), G4 (+30ms): total spread 40ms <= 50ms
    const r1 = judge.evaluateNoteOn({ midiNote: 60, rawBeat: msToBeats(-10, bpm), bpm })
    expect(r1.grade).toBe('pending')
    expect(r1.missingNotes).toEqual([64, 67])

    const r2 = judge.evaluateNoteOn({ midiNote: 64, rawBeat: msToBeats(10, bpm), bpm })
    expect(r2.grade).toBe('pending')
    expect(r2.missingNotes).toEqual([67])

    const r3 = judge.evaluateNoteOn({ midiNote: 67, rawBeat: msToBeats(30, bpm), bpm })
    expect(r3.grade).toBe('perfect')
    expect(r3.missingNotes).toEqual([])
    expect(r3.rollSpreadMs).toBeCloseTo(40, 1)
    expect(r3.deltaMs).toBeCloseTo(10, 1)

    // Single-note cluster at beat 2 resolves immediately without pending state
    const single = judge.evaluateNoteOn({ midiNote: 69, rawBeat: 2, bpm })
    expect(single.grade).toBe('perfect')
    expect(single.rollSpreadMs).toBe(0)
    expect(judge.collectMisses(3.9, bpm)).toEqual([])
  })

  it('rejects notes arriving past chordRollMs and sweeps incomplete chords as misses', () => {
    const clusters = groupNotesIntoChordClusters({
      notes: twoHandNotes,
      activeParts: ['right'],
    })
    const judge = new PolyphonicChordJudge({
      clusters,
      loopBeats: 4,
      windows: TIMING_WINDOW_PRESETS.generous,
      chordRollMs: 45,
    })

    // Start chord on beat 0, then wait 70ms (> 45ms roll window) for second note
    expect(judge.evaluateNoteOn({ midiNote: 60, rawBeat: 0, bpm }).grade).toBe('pending')
    const tooSlow = judge.evaluateNoteOn({
      midiNote: 64,
      rawBeat: msToBeats(70, bpm),
      bpm,
    })
    expect(tooSlow.grade).toBe('extra')

    // Sweeping at +80ms reports the incomplete chord as a miss with missing notes intact
    const misses = judge.collectMisses(msToBeats(80, bpm), bpm)
    expect(misses).toHaveLength(1)
    expect(misses[0].grade).toBe('miss')
    expect(misses[0].matchedNotes).toEqual([60])
    expect(misses[0].missingNotes).toEqual([64, 67])
  })
})
