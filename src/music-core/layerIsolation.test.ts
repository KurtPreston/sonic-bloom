import { describe, expect, it } from 'vitest'
import {
  ECHO_SENTINEL_SONG,
  HORIZON_BLOOM_SONG,
  LEVEL_1_KICK_SNARE_SONG,
  LEVEL_2_HIHAT_GROOVE_SONG,
  SectionTracker,
  TIMING_WINDOW_PRESETS,
  buildIsolationLadder,
  buildPartIsolationLadder,
  buildPhraseChunkLadder,
  computeEffectiveBpm,
  stepTempoScaleDown,
  stepTempoScaleUp,
  type SongChart,
  type SongSection,
} from './index'

function hitAllExpected(tracker: SectionTracker, bpm: number): void {
  const run = tracker.getActiveRun()
  for (const note of run.section.expectedDrums) {
    if (note.role === 'boss') {
      continue
    }
    tracker.evaluateHit({
      voice: note.voice,
      rawBeat: run.startBeat + note.beat,
      bpm,
    })
  }
}

describe('buildIsolationLadder', () => {
  it('builds kick -> kick+snare -> hihat -> hihat+kick for a 3-voice groove and moves dropped notes to backing', () => {
    const fullRock = LEVEL_2_HIHAT_GROOVE_SONG.sections.find((s) => s.id === 'l2-2c')!
    const ladder = buildIsolationLadder(fullRock)

    expect(ladder.map((s) => s.label)).toEqual([
      'Kick',
      'Kick + Snare',
      'Hi-Hat',
      'Hi-Hat + Kick',
    ])

    // Every step partitions the full section's notes between player and backing without loss
    for (const step of ladder) {
      expect(step.section.expectedDrums.length + step.backingDrums.length).toBe(
        fullRock.expectedDrums.length,
      )
      const activeSet = new Set(step.activeVoices)
      expect(step.section.expectedDrums.every((n) => activeSet.has(n.voice))).toBe(true)
      expect(step.backingDrums.every((n) => !activeSet.has(n.voice))).toBe(true)
    }
  })

  it('builds a single kick step for a kick+snare section, supports boss call-response isolation, and returns empty for single-voice sections', () => {
    const kickOnly = LEVEL_1_KICK_SNARE_SONG.sections[0]
    const kickSnare = LEVEL_1_KICK_SNARE_SONG.sections[2]
    const bossSection = ECHO_SENTINEL_SONG.sections[2]

    expect(buildIsolationLadder(kickOnly)).toEqual([])
    expect(buildIsolationLadder(kickSnare).map((s) => s.label)).toEqual(['Kick'])

    // Multi-voice call-response boss sections isolate both boss call and player echo voices
    const bossLadder = buildIsolationLadder(bossSection)
    expect(bossLadder.length).toBeGreaterThan(0)
    expect(bossLadder[0].label).toBe('Kick')
    expect(bossLadder[0].section.expectedDrums.every((n) => n.voice === 'kick')).toBe(true)
    expect(bossLadder[0].section.expectedDrums.some((n) => n.role === 'boss')).toBe(true)
    expect(bossLadder[0].section.expectedDrums.some((n) => n.role === 'player')).toBe(true)
    expect(bossLadder[0].backingDrums).toEqual([])
  })
})

describe('SectionTracker automatic layer isolation', () => {
  const fullRockSection = LEVEL_2_HIHAT_GROOVE_SONG.sections.find((s) => s.id === 'l2-2c')!
  const singleSectionChart: SongChart = {
    id: 'test-rock',
    title: 'Test Rock',
    description: 'Single multi-voice groove section for isolation testing',
    mode: 'traversal',
    defaultBpm: 80,
    beatsPerMeasure: 4,
    sections: [{ ...fullRockSection, index: 0 }],
  }

  it('enters isolation after 2 fails, climbs all 4 steps back to full, then requires 4 fails to simplify again', () => {
    const tracker = new SectionTracker({
      chart: singleSectionChart,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    // Fail 1: stays on full section
    let run = tracker.getActiveRun()
    let { outcome } = tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: 80 })
    expect(outcome?.status).toBe('retrying')
    expect(outcome?.isolationTransition).toBeUndefined()
    expect(tracker.getSnapshot().isolation).toBeNull()

    // Fail 2: enters isolation at step 0 (Kick)
    run = tracker.getActiveRun()
    // Once all notes have expired mid-bar, projected next section already previews Kick-only
    tracker.advance({ rawBeat: run.endBeat - 0.05, bpm: 80 })
    expect(
      new Set(tracker.getProjectedNextSection().expectedDrums.map((n) => n.voice)),
    ).toEqual(new Set(['kick']))

    ;({ outcome } = tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: 80 }))
    expect(outcome?.isolationTransition).toBe('entered')
    expect(outcome?.nextIsolation?.label).toBe('Kick')
    expect(tracker.getSnapshot().backoffCount).toBe(1)
    expect(tracker.getActiveRun().backingDrums.length).toBeGreaterThan(0)

    // Climb through Kick -> Kick + Snare -> Hi-Hat -> Hi-Hat + Kick -> weave back to full
    const expectedSteps = ['Kick', 'Kick + Snare', 'Hi-Hat', 'Hi-Hat + Kick']
    for (let i = 0; i < expectedSteps.length; i += 1) {
      expect(tracker.getSnapshot().isolation?.label).toBe(expectedSteps[i])
      hitAllExpected(tracker, 80)
      const active = tracker.getActiveRun()
      ;({ outcome } = tracker.advance({ rawBeat: active.endBeat + 0.01, bpm: 80 }))
      expect(outcome?.status).toBe('passed')
      expect(outcome?.isolationTransition).toBe(
        i < expectedSteps.length - 1 ? 'step-advanced' : 'weaving-back',
      )
    }

    // Back on the full section
    expect(tracker.getSnapshot().isolation).toBeNull()
    expect(tracker.getActiveRun().backingDrums).toEqual([])

    // Fails 1–3 after weaving back stay on the full section
    for (let fail = 1; fail <= 3; fail += 1) {
      const active = tracker.getActiveRun()
      ;({ outcome } = tracker.advance({ rawBeat: active.endBeat + 0.01, bpm: 80 }))
      expect(outcome?.isolationTransition).toBeUndefined()
      expect(tracker.getSnapshot().isolation).toBeNull()
    }

    // Fail 4 after weaving back simplifies again
    const active = tracker.getActiveRun()
    ;({ outcome } = tracker.advance({ rawBeat: active.endBeat + 0.01, bpm: 80 }))
    expect(outcome?.isolationTransition).toBe('entered')
    expect(tracker.getSnapshot().isolation?.label).toBe('Kick')
    expect(tracker.getSnapshot().backoffCount).toBe(2)
  })

  it('never isolates a single-voice section even after repeated failures', () => {
    const tracker = new SectionTracker({
      chart: LEVEL_1_KICK_SNARE_SONG,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    for (let i = 0; i < 4; i += 1) {
      const active = tracker.getActiveRun()
      tracker.advance({ rawBeat: active.endBeat + 0.01, bpm: 78 })
    }

    expect(tracker.getSnapshot().isolation).toBeNull()
    expect(tracker.getSnapshot().backoffCount).toBe(0)
  })
})

describe('3-axis adaptive mastery scaffolding (parts, phrase chunks, tempo)', () => {
  const twoHandPianoSection: SongSection = {
    id: 'piano-2bar',
    index: 0,
    title: 'Two-Hand Etude',
    kind: 'groove',
    mode: 'sheet-music',
    measures: 2,
    phraseMeasures: 2,
    totalBeats: 8,
    passThreshold: 0.75,
    intensity: 1,
    expectedDrums: [],
    chords: [
      { id: 'c1', beat: 0, durationBeats: 4, symbol: 'C', midiNotes: [48, 60, 64, 67], color: '#38bdf8' },
      { id: 'c2', beat: 4, durationBeats: 4, symbol: 'G', midiNotes: [43, 55, 59, 62], color: '#f59e0b' },
    ],
    instrumentStreams: [
      {
        instrumentId: 'piano',
        instrumentName: 'Grand Piano',
        performanceClass: 'polyphonic',
        role: 'player',
        pitched: [
          { id: 'lh1', beat: 0, durationBeats: 2, midiNote: 48, part: 'left', role: 'player' },
          { id: 'rh1', beat: 0, durationBeats: 1, midiNote: 60, part: 'right', role: 'player' },
          { id: 'lh2', beat: 4, durationBeats: 2, midiNote: 43, part: 'left', role: 'player' },
          { id: 'rh2', beat: 4, durationBeats: 1, midiNote: 67, part: 'right', role: 'player' },
        ],
      },
    ],
  }

  it('builds a Left Hand -> Right Hand part isolation ladder for polyphonic pitched sections', () => {
    const ladder = buildPartIsolationLadder(twoHandPianoSection)
    expect(ladder.map((step) => step.label)).toEqual(['Left Hand', 'Right Hand'])
    expect(ladder[0].activeParts).toEqual(['left'])
    expect(ladder[1].activeParts).toEqual(['right'])

    const leftNotes = ladder[0].section.instrumentStreams?.[0].pitched ?? []
    const rightNotes = ladder[1].section.instrumentStreams?.[0].pitched ?? []
    expect(leftNotes.map((n) => n.midiNote)).toEqual([48, 43])
    expect(rightNotes.map((n) => n.midiNote)).toEqual([60, 67])
  })

  it('splits multi-measure pitched and call-response sections into rebased phrase chunks', () => {
    const pianoChunks = buildPhraseChunkLadder({
      section: twoHandPianoSection,
      chunkMeasures: 1,
      beatsPerMeasure: 4,
    })
    expect(pianoChunks.map((c) => c.label)).toEqual(['Bar 1', 'Bar 2'])
    expect(pianoChunks[0].section.measures).toBe(1)
    expect(pianoChunks[0].section.totalBeats).toBe(4)
    expect(pianoChunks[1].section.instrumentStreams?.[0].pitched?.map((n) => n.beat)).toEqual([0, 0])
    expect(pianoChunks[1].section.chords[0].symbol).toBe('G')
    expect(pianoChunks[1].section.chords[0].beat).toBe(0)

    // Call-response 2-bar phrase splits into two 1-bar boss+echo chunks (2 measures each)
    const boss2Bar = ECHO_SENTINEL_SONG.sections[2]
    const bossChunks = buildPhraseChunkLadder({
      section: boss2Bar,
      chunkMeasures: 1,
      beatsPerMeasure: 4,
    })
    expect(bossChunks).toHaveLength(2)
    expect(bossChunks[0].section.phraseMeasures).toBe(1)
    expect(bossChunks[0].section.measures).toBe(2)
    expect(bossChunks[0].section.expectedDrums.some((n) => n.role === 'boss')).toBe(true)
    expect(bossChunks[0].section.expectedDrums.some((n) => n.role === 'player')).toBe(true)
  })

  it('steps tempo scale down and back up cleanly within configured bounds', () => {
    const config = { minScale: 0.7, stepDown: 0.1, stepUp: 0.1, minBpm: 45 }
    const s1 = stepTempoScaleDown({ currentScale: 1, config })
    const s2 = stepTempoScaleDown({ currentScale: s1, config })
    const s3 = stepTempoScaleDown({ currentScale: s2, config })
    const s4 = stepTempoScaleDown({ currentScale: s3, config })
    expect([s1, s2, s3, s4]).toEqual([0.9, 0.8, 0.7, 0.7])
    expect(computeEffectiveBpm({ targetBpm: 100, tempoScale: s3, minBpm: 45 })).toBe(70)
    expect(computeEffectiveBpm({ targetBpm: 50, tempoScale: 0.7, minBpm: 45 })).toBe(45)

    const up1 = stepTempoScaleUp({ currentScale: 0.7, config })
    const up2 = stepTempoScaleUp({ currentScale: 0.95, config })
    expect(up1).toBe(0.8)
    expect(up2).toBe(1)
  })

  it('integrates phrase chunking and tempo scaling inside SectionTracker when enabled', () => {
    const twoBarGroove = HORIZON_BLOOM_SONG.sections[1] // 2-measure Kick+Snare+Hi-Hat groove
    const chart: SongChart = {
      id: 'adaptive-3axis-test',
      title: 'Adaptive 3-Axis Test',
      description: '',
      mode: 'traversal',
      defaultBpm: 100,
      beatsPerMeasure: 4,
      sections: [{ ...twoBarGroove, index: 0 }],
    }

    const tracker = new SectionTracker({
      chart,
      windows: TIMING_WINDOW_PRESETS.generous,
      adaptiveConfig: {
        enablePhraseChunking: true,
        chunkFailThreshold: 2,
        chunkMeasures: 1,
        enableTempoScaling: true,
        tempoFailThreshold: 1,
        tempoConfig: { minScale: 0.7, stepDown: 0.1, stepUp: 0.15 },
      },
    })

    // Fail 1 on full section: tempo slows to 0.9 (90 BPM)
    let run = tracker.getActiveRun()
    tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: 100 })
    expect(tracker.getSnapshot().tempoScale).toBe(0.9)
    expect(tracker.getSnapshot().recommendedBpm).toBe(90)

    // Fail 2 on full section: enters Kick isolation and slows tempo to 0.8 (80 BPM)
    run = tracker.getActiveRun()
    tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: 90 })
    expect(tracker.getSnapshot().isolation?.label).toBe('Kick')
    expect(tracker.getSnapshot().tempoScale).toBe(0.8)

    // Fail 2 times on Kick isolation -> splits into 1-bar phrase chunks (Kick · Bar 1)
    for (let i = 0; i < 2; i += 1) {
      run = tracker.getActiveRun()
      tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: run.recommendedBpm })
    }
    expect(tracker.getSnapshot().isolation?.label).toBe('Kick · Bar 1')
    expect(tracker.getSnapshot().isolation?.chunk).toEqual({
      startMeasure: 0,
      lengthMeasures: 1,
      chunkIndex: 0,
      totalChunks: 2,
    })
    expect(tracker.getActiveRun().section.measures).toBe(1)

    // Pass Bar 1 -> advances to Bar 2 and ramps tempo up
    const bpmBeforePass = tracker.getSnapshot().recommendedBpm
    hitAllExpected(tracker, bpmBeforePass)
    run = tracker.getActiveRun()
    tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: bpmBeforePass })
    expect(tracker.getSnapshot().isolation?.label).toBe('Kick · Bar 2')
    expect(tracker.getSnapshot().recommendedBpm).toBeGreaterThan(bpmBeforePass)

    // Pass Bar 2 -> returns to full 2-bar Kick isolation step
    hitAllExpected(tracker, tracker.getSnapshot().recommendedBpm)
    run = tracker.getActiveRun()
    tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: run.recommendedBpm })
    expect(tracker.getSnapshot().isolation?.label).toBe('Kick')
    expect(tracker.getActiveRun().section.measures).toBe(2)
  })
})
