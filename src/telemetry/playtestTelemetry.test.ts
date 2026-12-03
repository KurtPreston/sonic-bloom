import { describe, expect, it } from 'vitest'
import {
  PlaytestTelemetryStore,
  formatTelemetryCsv,
  summarizeSectionDifficulty,
  type SectionAttemptRecord,
} from './playtestTelemetry'

function makeRecord(overrides: Partial<SectionAttemptRecord>): SectionAttemptRecord {
  return {
    id: 'att-1',
    timestamp: '2026-12-03T00:00:00.000Z',
    sessionId: 'sess-1',
    playerTag: 'Tester',
    songId: 'level-1-kick-snare',
    songVersion: '1.1.0',
    mode: 'traversal',
    bpm: 78,
    timingPreset: 'generous',
    sectionId: 'l1-3a',
    sectionIndex: 5,
    sectionTitle: '3a Double Kick',
    attemptNumber: 1,
    isolationLabel: null,
    hits: 4,
    misses: 4,
    extraHits: 2,
    shadowedHits: 1,
    totalExpected: 8,
    accuracyPct: 50,
    requiredPct: 70,
    passed: false,
    status: 'retrying',
    rawHits: [
      {
        voice: 'kick',
        rawBeat: 0.04,
        localBeat: 0.04,
        deltaMs: 30,
        grade: 'perfect',
        shadowed: false,
        velocity: 0.9,
        audioTimeSec: 1.0,
      },
    ],
    ...overrides,
  }
}

describe('playtestTelemetry', () => {
  it('flags sections whose first-attempt pass rate drops below 60% as difficulty spikes', () => {
    const records: SectionAttemptRecord[] = [
      makeRecord({ sectionId: 'l1-1a', sectionIndex: 0, passed: true, accuracyPct: 100 }),
      makeRecord({ sectionId: 'l1-1a', sectionIndex: 0, passed: true, accuracyPct: 90 }),
      makeRecord({ sectionId: 'l1-3a', sectionIndex: 5, passed: false, accuracyPct: 40 }),
      makeRecord({ sectionId: 'l1-3a', sectionIndex: 5, passed: false, accuracyPct: 50 }),
      makeRecord({ sectionId: 'l1-3a', sectionIndex: 5, passed: true, accuracyPct: 80 }),
      // Isolation step should not dilute first-attempt full-section pass rate
      makeRecord({
        sectionId: 'l1-3a',
        sectionIndex: 5,
        isolationLabel: 'Kick',
        passed: true,
        accuracyPct: 100,
      }),
    ]

    const summary = summarizeSectionDifficulty({ records, songId: 'level-1-kick-snare' })
    expect(summary).toHaveLength(2)
    expect(summary[0].firstAttemptPassRatePct).toBe(100)
    expect(summary[0].isDifficultySpike).toBe(false)
    expect(summary[1].firstAttemptPassRatePct).toBe(33)
    expect(summary[1].isDifficultySpike).toBe(true)
  })

  it('stores raw hit timings and exports valid CSV and JSON', () => {
    const store = new PlaytestTelemetryStore()
    store.setPlayerTag('DrummerA')
    const rec = store.recordAttempt({
      songId: 'level-1-kick-snare',
      songVersion: '1.1.0',
      mode: 'traversal',
      bpm: 78,
      timingPreset: 'generous',
      sectionId: 'claus-1a',
      sectionIndex: 13,
      sectionTitle: 'B1 4-on-Floor',
      attemptNumber: 1,
      isolationLabel: null,
      hits: 4,
      misses: 0,
      extraHits: 1,
      shadowedHits: 0,
      totalExpected: 4,
      accuracyPct: 100,
      requiredPct: 70,
      passed: true,
      status: 'passed',
      rawHits: [
        {
          voice: 'kick',
          rawBeat: 4.02,
          localBeat: 4.02,
          deltaMs: 15,
          grade: 'perfect',
          shadowed: false,
          velocity: 0.85,
          audioTimeSec: 3.1,
        },
      ],
    })

    expect(rec.playerTag).toBe('DrummerA')
    expect(rec.rawHits).toHaveLength(1)
    const csv = formatTelemetryCsv(store.getRecords())
    expect(csv).toContain('DrummerA')
    expect(csv).toContain('claus-1a')
    expect(JSON.parse(store.exportJson())).toHaveLength(1)
  })
})
