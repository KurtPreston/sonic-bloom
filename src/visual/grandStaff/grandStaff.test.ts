import { describe, expect, it } from 'vitest'
import {
  durationStyle,
  layoutGrandStaff,
  ledgerPositions,
  midiToStaffPosition,
  staffForNote,
  staffLinePosition,
} from './layout'
import { clefGap, staffGeometry } from './renderer'

const note = (id: string, at: [beat: number, midiNote: number], part?: string) => ({
  beat: at[0],
  midiNote: at[1],
  id,
  durationBeats: 1,
  part,
})

describe('pitch to staff mapping', () => {
  it('places reference pitches on the correct lines', () => {
    expect(staffLinePosition(64, 'treble')).toBe(0) // E4 bottom line
    expect(staffLinePosition(77, 'treble')).toBe(8) // F5 top line
    expect(staffLinePosition(60, 'treble')).toBe(-2) // middle C ledger
    expect(staffLinePosition(43, 'bass')).toBe(0) // G2 bottom line
    expect(staffLinePosition(57, 'bass')).toBe(8) // A3 top line
    expect(staffLinePosition(60, 'bass')).toBe(10) // middle C above bass
  })

  it('spells black keys as sharps on the natural line below', () => {
    const cs4 = midiToStaffPosition(61)
    expect(cs4.accidental).toBe('sharp')
    expect(cs4.step).toBe(midiToStaffPosition(60).step)
    expect(cs4.name).toBe('C#4')
  })
})

describe('ledger lines', () => {
  it('returns none inside the staff', () => {
    expect(ledgerPositions(0)).toEqual([])
    expect(ledgerPositions(8)).toEqual([])
    expect(ledgerPositions(-1)).toEqual([])
  })

  it('counts ledger lines above and below', () => {
    expect(ledgerPositions(-2)).toEqual([-2])
    expect(ledgerPositions(-5)).toEqual([-2, -4])
    expect(ledgerPositions(10)).toEqual([10])
    expect(ledgerPositions(13)).toEqual([10, 12])
  })
})

describe('hand routing', () => {
  it('uses the part tag before pitch', () => {
    expect(staffForNote({ midiNote: 50, part: 'rh' })).toBe('treble')
    expect(staffForNote({ midiNote: 72, part: 'left' })).toBe('bass')
  })

  it('falls back to the C4 split', () => {
    expect(staffForNote({ midiNote: 60 })).toBe('treble')
    expect(staffForNote({ midiNote: 59 })).toBe('bass')
  })

  it('maps durations to notehead styles', () => {
    expect([4, 2, 1, 0.5].map(durationStyle)).toEqual(['whole', 'half', 'quarter', 'eighth'])
  })
})

describe('layout', () => {
  const layout = layoutGrandStaff({
    notes: [
      note('a', [0, 64], 'rh'),
      note('b', [0, 67], 'rh'),
      note('c', [0, 48], 'lh'),
      note('d', [4, 62], 'rh'),
    ],
    totalBeats: 8,
    left: 100,
    right: 500,
    chunk: { startMeasure: 1, endMeasure: 2 },
  })

  it('groups simultaneous same-hand notes into one chord', () => {
    const treble0 = layout.groups.find((g) => g.staff === 'treble' && g.beat === 0)
    expect(treble0?.noteIds).toEqual(['a', 'b'])
    expect(layout.groups.filter((g) => g.beat === 0)).toHaveLength(2)
  })

  it('computes barline and chunk bounds across the measure span', () => {
    expect(layout.barlines.map((b) => b.x)).toEqual([300, 500])
    expect(layout.chunk).toEqual({ startMeasure: 1, endMeasure: 2, x0: 300, x1: 500 })
  })

  it('displaces adjacent seconds in a chord', () => {
    const seconds = layoutGrandStaff({
      notes: [note('x', [0, 64]), note('y', [0, 65])],
      totalBeats: 4,
      left: 0,
      right: 100,
    })
    expect(seconds.notes.filter((n) => n.displaced).map((n) => n.id)).toEqual(['y'])
  })

  it('falls back to backing chord tones when no notes exist', () => {
    const chords = layoutGrandStaff({
      notes: [],
      chords: [
        { id: 'c1', beat: 0, durationBeats: 4, symbol: 'C', midiNotes: [48, 64, 67], color: '#fff' },
      ],
      totalBeats: 4,
      left: 0,
      right: 100,
    })
    expect(chords.notes.every((n) => n.backing)).toBe(true)
    expect(chords.groups.map((g) => g.staff).sort()).toEqual(['bass', 'treble'])
  })
})

describe('clef clearance', () => {
  it('leaves clear margin between the clefs and beat 0 at every staff size', () => {
    for (const height of [100, 200, 400]) {
      const { space } = staffGeometry(height)
      expect(clefGap(space)).toBeGreaterThanOrEqual(space * 0.9)
    }
  })
})
