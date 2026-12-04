import { describe, expect, it } from 'vitest'
import {
  ECHO_SENTINEL_SONG,
  HORIZON_BLOOM_SONG,
  LEVEL_1_KICK_SNARE_SONG,
  LEVEL_2_HIHAT_GROOVE_SONG,
  LEVEL_3_CRASH_DYNAMICS_SONG,
  SectionTracker,
  TIMING_WINDOW_PRESETS,
  TRAVERSAL_SONGS,
} from './index'

describe('SectionTracker', () => {
  it('advances from 1-bar to 2-bar section when phrase accuracy clears threshold', () => {
    const tracker = new SectionTracker({
      chart: HORIZON_BLOOM_SONG,
      windows: TIMING_WINDOW_PRESETS.standard,
    })

    const firstSection = tracker.getActiveRun().section
    expect(firstSection.measures).toBe(1)

    // Hit every expected note in section 1 on time
    for (const note of firstSection.expectedDrums) {
      const res = tracker.evaluateHit({
        voice: note.voice,
        rawBeat: note.beat,
        bpm: 84,
      })
      expect(res?.grade).toBe('perfect')
    }

    const { outcome } = tracker.advance({ rawBeat: 4.01, bpm: 84 })
    expect(outcome?.status).toBe('passed')
    expect(outcome?.accuracyPct).toBe(100)
    expect(outcome?.nextSectionMeasures).toBe(2)

    const snap = tracker.getSnapshot()
    expect(snap.sectionIndex).toBe(1)
    expect(snap.sectionMeasures).toBe(2)
    expect(snap.attemptNumber).toBe(1)
    expect(snap.completedSections).toEqual([0])
  })

  it('retries the same section when accuracy falls below threshold and increments attempt', () => {
    const tracker = new SectionTracker({
      chart: HORIZON_BLOOM_SONG,
      windows: TIMING_WINDOW_PRESETS.standard,
    })

    // Only hit 1 of 4 notes (25% < 70%)
    tracker.evaluateHit({ voice: 'kick', rawBeat: 0, bpm: 84 })
    const { misses, outcome } = tracker.advance({ rawBeat: 4.02, bpm: 84 })

    expect(misses.length).toBe(3)
    expect(outcome?.status).toBe('retrying')
    expect(outcome?.accuracyPct).toBe(25)
    expect(outcome?.requiredPct).toBe(70)

    const snap = tracker.getSnapshot()
    expect(snap.sectionIndex).toBe(0)
    expect(snap.attemptNumber).toBe(2)
    expect(snap.sectionStartBeat).toBe(4)
    expect(snap.sectionEndBeat).toBe(8)
  })

  it('escalates Boss Echo from 1-bar to 2-bar to 4-bar phrases and completes the song', () => {
    const tracker = new SectionTracker({
      chart: ECHO_SENTINEL_SONG,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    const expectedPhraseMeasures = [1, 1, 2, 4]
    let lastOutcomeStatus: string | undefined

    for (let i = 0; i < ECHO_SENTINEL_SONG.sections.length; i += 1) {
      const run = tracker.getActiveRun()
      expect(run.section.phraseMeasures).toBe(expectedPhraseMeasures[i])

      for (const note of run.section.expectedDrums) {
        if (note.role === 'boss') {
          continue
        }
        const res = tracker.evaluateHit({
          voice: note.voice,
          rawBeat: run.startBeat + note.beat,
          bpm: 82,
        })
        expect(res?.grade).toBe('perfect')
      }

      const { outcome } = tracker.advance({
        rawBeat: run.endBeat + 0.01,
        bpm: 82,
      })
      lastOutcomeStatus = outcome?.status
    }

    expect(lastOutcomeStatus).toBe('song-complete')
    expect(tracker.getSnapshot().songCompleted).toBe(true)
    expect(tracker.getSnapshot().completedSections).toEqual([0, 1, 2, 3])
  })

  it('jumps cleanly to a chosen section and marks earlier sections complete', () => {
    const tracker = new SectionTracker({
      chart: LEVEL_1_KICK_SNARE_SONG,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    const bootsIndex = LEVEL_1_KICK_SNARE_SONG.sections.findIndex((s) => s.boss?.id === 'boots')
    expect(bootsIndex).toBeGreaterThan(0)

    tracker.jumpToSection(bootsIndex)
    const snap = tracker.getSnapshot()
    expect(snap.sectionIndex).toBe(bootsIndex)
    expect(snap.sectionStartBeat).toBe(0)
    expect(snap.attemptNumber).toBe(1)
    expect(snap.completedSections.length).toBe(bootsIndex)
    expect(snap.isolation).toBeNull()
  })

  it('blocks rapid out-of-time thrashing via per-voice hit shadow while allowing musical embellishments', () => {
    const tracker = new SectionTracker({
      chart: LEVEL_1_KICK_SNARE_SONG,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    // Jump to a kick+snare section (l1-1c: Basic Groove, kick on 1 & 3, snare on 2 & 4)
    const kickSnareIdx = LEVEL_1_KICK_SNARE_SONG.sections.findIndex((s) => s.id === 'l1-1c')
    tracker.jumpToSection(kickSnareIdx)
    const run = tracker.getActiveRun()

    // Rapidly hammer kick every 0.15 beats (< shadow of 0.25 beats): target beats get shadowed
    let shadowedCount = 0
    for (let b = -0.15; b <= 3.85; b += 0.15) {
      const res = tracker.evaluateHit({ voice: 'kick', rawBeat: run.startBeat + b, bpm: 80 })
      if (res?.shadowed) {
        shadowedCount += 1
      }
    }
    expect(shadowedCount).toBeGreaterThanOrEqual(3)

    // Thrashing causes immediate backoff into Kick-only isolation after a single failed attempt
    const { outcome } = tracker.advance({ rawBeat: run.endBeat + 0.01, bpm: 80 })
    expect(outcome?.status).toBe('retrying')
    expect(outcome?.isolationTransition).toBe('entered')
    expect(outcome?.nextIsolation?.label).toBe('Kick')

    // Contrast: a skilled drummer embellishing on 8th-note offbeats (spacing 0.5 >= 0.25) still passes cleanly
    tracker.jumpToSection(kickSnareIdx)
    const cleanRun = tracker.getActiveRun()
    for (const note of cleanRun.section.expectedDrums) {
      const res = tracker.evaluateHit({
        voice: note.voice,
        rawBeat: cleanRun.startBeat + note.beat,
        bpm: 80,
      })
      expect(res?.grade).toBe('perfect')
      // Add an embellishment 0.5 beats later on the same voice
      const emb = tracker.evaluateHit({
        voice: note.voice,
        rawBeat: cleanRun.startBeat + note.beat + 0.5,
        bpm: 80,
      })
      expect(emb?.shadowed).toBeUndefined()
    }
    const cleanOutcome = tracker.advance({ rawBeat: cleanRun.endBeat + 0.01, bpm: 80 }).outcome
    expect(cleanOutcome?.status).toBe('passed')
  })

  it('clears obstacles and freezes scoring once the final section is completed', () => {
    const tracker = new SectionTracker({
      chart: LEVEL_1_KICK_SNARE_SONG,
      windows: TIMING_WINDOW_PRESETS.generous,
    })

    // Jump to the final boss section and pass every player note
    const finalIndex = LEVEL_1_KICK_SNARE_SONG.sections.length - 1
    tracker.jumpToSection(finalIndex)
    const finalRun = tracker.getActiveRun()
    for (const note of finalRun.section.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      expect(
        tracker.evaluateHit({
          voice: note.voice,
          rawBeat: finalRun.startBeat + note.beat,
          bpm: 80,
        })?.grade,
      ).toBe('perfect')
    }

    const { outcome } = tracker.advance({ rawBeat: finalRun.endBeat + 0.01, bpm: 80 })
    expect(outcome?.status).toBe('song-complete')
    expect(tracker.isSongCompleted()).toBe(true)

    // Victory cruise loop keeps boss metadata for the modal but removes all obstacles
    const victoryRun = tracker.getActiveRun()
    expect(victoryRun.section.expectedDrums).toEqual([])
    expect(victoryRun.section.boss?.name).toBe('Boots the Cat')
    expect(victoryRun.totalExpected).toBe(0)
    expect(victoryRun.attemptNumber).toBe(1)
    expect(tracker.getProjectedNextSection().expectedDrums).toEqual([])

    // Advancing across multiple post-victory loops yields zero misses, zero outcomes, and ignores hits
    for (let beat = victoryRun.startBeat + 1; beat <= victoryRun.endBeat + 40; beat += 4) {
      const step = tracker.advance({ rawBeat: beat, bpm: 80 })
      expect(step.misses).toEqual([])
      expect(step.heldResults).toEqual([])
      expect(step.outcome).toBeNull()
    }
    expect(
      tracker.evaluateHit({
        voice: 'kick',
        rawBeat: victoryRun.endBeat + 41,
        bpm: 80,
      }),
    ).toBeNull()
  })
})

describe('SectionTracker section handover', () => {
  it('holds a hit made just before the handover, then resolves it as extra if the next section has no match', () => {
    const tracker = new SectionTracker({ chart: LEVEL_1_KICK_SNARE_SONG, windows: TIMING_WINDOW_PRESETS.generous })
    const first = tracker.getActiveRun()
    for (const note of first.section.expectedDrums) {
      tracker.evaluateHit({ voice: note.voice, rawBeat: note.beat, bpm: 78 })
    }

    // Pass 1a, then kick just before 1b starts; 1b is snare only
    expect(tracker.evaluateHit({ voice: 'kick', rawBeat: first.endBeat - 0.1, bpm: 78 })).toBeNull()
    const { heldResults, outcome } = tracker.advance({ rawBeat: first.endBeat + 0.01, bpm: 78 })
    expect(outcome?.status).toBe('passed')
    expect(heldResults.map((r) => r.grade)).toEqual(['extra'])
  })

  it('judges a held hit against a retried section’s first note', () => {
    const tracker = new SectionTracker({ chart: LEVEL_1_KICK_SNARE_SONG, windows: TIMING_WINDOW_PRESETS.generous })
    const first = tracker.getActiveRun()

    // Miss 1a entirely, then hit its retry's beat-1 kick 0.1 beats early
    expect(tracker.evaluateHit({ voice: 'kick', rawBeat: first.endBeat - 0.1, bpm: 78 })).toBeNull()
    const { heldResults, outcome } = tracker.advance({ rawBeat: first.endBeat + 0.01, bpm: 78 })
    expect(outcome?.status).toBe('retrying')
    expect(heldResults).toHaveLength(1)
    expect(heldResults[0].grade).toBe('good')
    expect(heldResults[0].timing).toBe('early')
  })
})

describe('Traversal level progression', () => {
  const allVoicesOf = (chart: typeof LEVEL_1_KICK_SNARE_SONG) =>
    new Set(chart.sections.flatMap((s) => s.expectedDrums.map((n) => n.voice)))

  it('leads TRAVERSAL_SONGS with Level 1, Level 2, and Level 3', () => {
    expect(TRAVERSAL_SONGS.slice(0, 3).map((s) => s.id)).toEqual([
      'level-1-kick-snare',
      'level-2-hihat',
      'level-3-crash',
    ])
  })

  it('limits Level 1 core groups to kick and snare, teases hi-hat before Boots, and adds crash in Level 3', () => {
    const l1CoreSections = LEVEL_1_KICK_SNARE_SONG.sections.filter(
      (s) => s.group !== '5 · Storm Clouds' && !s.boss,
    )
    const l1CoreVoices = new Set(l1CoreSections.flatMap((s) => s.expectedDrums.map((n) => n.voice)))
    expect([...l1CoreVoices].sort()).toEqual(['kick', 'snare'])
    expect([...allVoicesOf(LEVEL_2_HIHAT_GROOVE_SONG)].sort()).toEqual(['hihat-closed', 'kick', 'snare'])
    expect([...allVoicesOf(LEVEL_3_CRASH_DYNAMICS_SONG)].sort()).toEqual([
      'crash',
      'hihat-closed',
      'kick',
      'snare',
    ])
  })

  it('ends Level 1 with Storm Clouds foreshadowing and Boots the Cat (hat intro + boots-and-cats call-response)', () => {
    const stormSections = LEVEL_1_KICK_SNARE_SONG.sections.filter(
      (s) => s.group === '5 · Storm Clouds',
    )
    expect(stormSections.length).toBe(3)
    expect(stormSections.some((s) => s.expectedDrums.some((n) => n.voice === 'hihat-closed'))).toBe(
      true,
    )

    const bootsSections = LEVEL_1_KICK_SNARE_SONG.sections.filter((s) => s.boss?.id === 'boots')
    expect(bootsSections.map((s) => s.phraseMeasures)).toEqual([1, 1, 1, 1, 2, 2, 2, 4])
    // Boots opens on upbeat hi-hat, builds boots+hat and cats+hat, then lands on full boots-and-cats
    expect(new Set(bootsSections[0].expectedDrums.map((n) => n.voice))).toEqual(
      new Set(['hihat-closed']),
    )
    expect(bootsSections[3].id).toBe('boots-1c')
    expect(new Set(bootsSections[3].expectedDrums.map((n) => n.voice))).toEqual(
      new Set(['kick', 'snare', 'hihat-closed']),
    )

    for (const sec of bootsSections) {
      expect(sec.kind).toBe('call-response')
      const bossNotes = sec.expectedDrums.filter((n) => n.role === 'boss')
      const playerNotes = sec.expectedDrums.filter((n) => n.role === 'player')
      expect(playerNotes.length).toBe(bossNotes.length)
      const phraseBeats = sec.phraseMeasures * 4
      for (let i = 0; i < bossNotes.length; i += 1) {
        expect(playerNotes[i].voice).toBe(bossNotes[i].voice)
        expect(playerNotes[i].beat).toBe(bossNotes[i].beat + phraseBeats)
      }
    }
  })

  it('ends Level 2 with Claus the House Mouse (1 -> 2 -> 4 bar eighth-note hi-hat call-response)', () => {
    const clausSections = LEVEL_2_HIHAT_GROOVE_SONG.sections.filter((s) => s.boss?.id === 'claus')
    expect(clausSections.map((s) => s.phraseMeasures)).toEqual([1, 1, 2, 2, 4])
    expect(clausSections[0].boss?.name).toBe('Claus the House Mouse')

    for (const sec of clausSections) {
      expect(sec.kind).toBe('call-response')
      expect(new Set(sec.expectedDrums.map((n) => n.voice))).toEqual(
        new Set(['kick', 'snare', 'hihat-closed']),
      )
      const bossNotes = sec.expectedDrums.filter((n) => n.role === 'boss')
      const playerNotes = sec.expectedDrums.filter((n) => n.role === 'player')
      expect(playerNotes.length).toBe(bossNotes.length)
      const phraseBeats = sec.phraseMeasures * 4
      for (let i = 0; i < bossNotes.length; i += 1) {
        expect(playerNotes[i].voice).toBe(bossNotes[i].voice)
        expect(playerNotes[i].beat).toBe(bossNotes[i].beat + phraseBeats)
      }
    }
  })

  it('never adds more than one new voice between consecutive steps in Levels 1–3', () => {
    for (const chart of [LEVEL_1_KICK_SNARE_SONG, LEVEL_2_HIHAT_GROOVE_SONG, LEVEL_3_CRASH_DYNAMICS_SONG]) {
      for (let i = 1; i < chart.sections.length; i += 1) {
        const prev = new Set(chart.sections[i - 1].expectedDrums.map((n) => n.voice))
        const curr = new Set(chart.sections[i].expectedDrums.map((n) => n.voice))
        const added = [...curr].filter((v) => !prev.has(v))
        expect(added.length, `${chart.id} ${chart.sections[i].title}`).toBeLessThanOrEqual(1)
      }
    }
  })
})
