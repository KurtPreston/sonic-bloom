import { describe, expect, it } from 'vitest'
import {
  ECHO_SENTINEL_SONG,
  LEVEL_1_KICK_SNARE_SONG,
  LEVEL_2_HIHAT_GROOVE_SONG,
  SectionTracker,
  TIMING_WINDOW_PRESETS,
  buildIsolationLadder,
  type SongChart,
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
