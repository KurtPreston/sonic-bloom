import { describe, expect, it } from 'vitest'
import { msToBeats, type SongChart, type SongSection } from '../../music-core'
import { SheetMusicSession } from './index'

const BPM = 120

const etude: SongSection = {
  id: 'etude',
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
  chords: [],
  instrumentStreams: [
    {
      instrumentId: 'piano',
      instrumentName: 'Grand Piano',
      performanceClass: 'polyphonic',
      role: 'player',
      pitched: [
        { id: 'lh1', beat: 0, durationBeats: 2, midiNote: 48, part: 'left', role: 'player' },
        { id: 'rh1', beat: 0, durationBeats: 1, midiNote: 60, part: 'right', role: 'player' },
        { id: 'rh1b', beat: 0, durationBeats: 1, midiNote: 64, part: 'right', role: 'player' },
        { id: 'lh2', beat: 4, durationBeats: 2, midiNote: 43, part: 'left', role: 'player' },
        { id: 'rh2', beat: 4, durationBeats: 1, midiNote: 67, part: 'right', role: 'player' },
      ],
    },
  ],
}

const chart: SongChart = {
  id: 'etude-chart',
  title: 'Etude',
  description: 'test',
  mode: 'traversal',
  defaultBpm: BPM,
  beatsPerMeasure: 4,
  sections: [etude],
}

type Session = SheetMusicSession

// Play every pitch of every active cluster on time, then finish the attempt
function playPerfect(session: Session): void {
  const snap = session.getSnapshot()
  for (const { cluster } of snap.clusters) {
    for (const note of cluster.midiNotes) {
      session.noteOn({ midiNote: note, rawBeat: snap.attemptStartBeat + cluster.beat })
    }
  }
  session.advance(snap.attemptEndBeat)
}

function playNothing(session: Session): void {
  session.advance(session.getSnapshot().attemptEndBeat)
}

describe('SheetMusicSession', () => {
  it('passes a rolled chord within the roll window and rejects a too-slow roll', () => {
    const session = new SheetMusicSession({ chart, adaptive: { enablePartIsolation: false } })
    const roll = msToBeats(40, BPM)
    session.noteOn({ midiNote: 48, rawBeat: 0 })
    session.noteOn({ midiNote: 60, rawBeat: roll / 2 })
    const last = session.noteOn({ midiNote: 64, rawBeat: roll })
    expect(last?.grade).toBe('perfect')
    expect(session.getSnapshot().hitClusters).toHaveLength(1)

    // Second chord rolled over 400ms never completes
    session.noteOn({ midiNote: 43, rawBeat: 4 })
    session.noteOn({ midiNote: 67, rawBeat: 4 + msToBeats(120, BPM) })
    session.advance(4 + msToBeats(400, BPM))
    expect(session.getSnapshot().missedClusters).toHaveLength(1)
  })

  it('recovers from a wrong pitch without losing the chord', () => {
    const session = new SheetMusicSession({ chart, adaptive: { enablePartIsolation: false } })
    const wrong = session.noteOn({ midiNote: 49, rawBeat: 0 })
    expect(wrong?.grade).toBe('extra')
    for (const midiNote of [48, 60, 64]) {
      session.noteOn({ midiNote, rawBeat: msToBeats(30, BPM) })
    }
    const snap = session.getSnapshot()
    expect(snap.hitClusters).toHaveLength(1)
    expect(snap.extraNotes).toBe(1)
    expect(snap.accuracy).toBe(0.5)
  })

  it('walks Left Hand -> Right Hand -> both hands, then completes', () => {
    const session = new SheetMusicSession({ chart })
    const labels: string[] = []
    const transitions: string[] = []
    for (let i = 0; i < 3; i += 1) {
      const snap = session.getSnapshot()
      labels.push(`${snap.stepLabel}:${snap.activeHand}`)
      playPerfect(session)
      transitions.push(session.getSnapshot().complete ? 'complete' : 'next')
    }
    expect(labels).toEqual(['Left Hand:left', 'Right Hand:right', 'Both Hands:both'])
    expect(transitions).toEqual(['next', 'next', 'complete'])
    expect(session.getSnapshot().complete).toBe(true)
  })

  it('exposes inactive-hand backing notes with attempt-relative beats', () => {
    const session = new SheetMusicSession({ chart })
    const left = session.getSnapshot()
    expect(left.activeParts).toEqual(['left'])
    expect(left.backingNotes.map((n) => n.midiNote)).toEqual([60, 64, 67])
    expect(left.clusters.map((c) => c.cluster.midiNotes)).toEqual([[48], [43]])

    playPerfect(session)
    const right = session.getSnapshot()
    expect(right.activeHand).toBe('right')
    expect(right.backingNotes.map((n) => n.midiNote)).toEqual([48, 43])

    playPerfect(session)
    expect(session.getSnapshot().backingNotes).toEqual([])
  })

  it('splits into phrase chunks on repeated failure, then weaves back', () => {
    const session = new SheetMusicSession({ chart })
    const outcomes = []
    for (let i = 0; i < 2; i += 1) {
      outcomes.push(...session.advance(session.getSnapshot().attemptEndBeat))
    }
    expect(outcomes.map((o) => o.transition)).toEqual(['retry', 'chunking'])
    const chunked = session.getSnapshot()
    expect(chunked.stepLabel).toBe('Left Hand · Bar 1')
    expect(chunked.chunk?.totalChunks).toBe(2)
    expect(chunked.activeParts).toEqual(['left'])
    expect(chunked.clusters).toHaveLength(1)

    playPerfect(session)
    expect(session.getSnapshot().stepLabel).toBe('Left Hand · Bar 2')
    playPerfect(session)
    const woven = session.getSnapshot()
    expect(woven.stepLabel).toBe('Left Hand')
    expect(woven.chunk).toBeNull()
  })

  it('steps tempo down on failure and ramps back up on success', () => {
    const session = new SheetMusicSession({
      chart,
      adaptive: { enablePhraseChunking: false },
    })
    expect(session.getSnapshot().effectiveBpm).toBe(120)

    playNothing(session)
    expect(session.getSnapshot().tempoScale).toBe(0.9)
    expect(session.getSnapshot().effectiveBpm).toBe(108)
    playNothing(session)
    expect(session.getSnapshot().effectiveBpm).toBe(96)
    expect(session.getSnapshot().targetBpm).toBe(120)

    playPerfect(session)
    expect(session.getSnapshot().effectiveBpm).toBe(108)
    playPerfect(session)
    expect(session.getSnapshot().effectiveBpm).toBe(120)
  })

  it('honours manual hand lock, tempo override, section jump, and adaptive toggle', () => {
    const session = new SheetMusicSession({ chart })
    session.setHandLock('right')
    let snap = session.getSnapshot()
    expect(snap.stepLabel).toBe('Right Hand')
    expect(snap.totalSteps).toBe(1)
    expect(snap.handLock).toBe('right')

    // A locked hand step passes straight through to completion
    playPerfect(session)
    expect(session.getSnapshot().complete).toBe(true)
    expect(session.jumpToSection(0)).toBe(true)
    expect(session.jumpToSection(9)).toBe(false)
    snap = session.getSnapshot()
    expect(snap.complete).toBe(false)
    expect(snap.activeHand).toBe('right')

    session.setHandLock('both')
    expect(session.getSnapshot().backingNotes).toEqual([])
    session.setTempoOverride(90)
    expect(session.getSnapshot().effectiveBpm).toBe(90)
    session.setTempoOverride(null)

    session.setHandLock(null)
    session.setAdaptiveEnabled(false)
    snap = session.getSnapshot()
    expect(snap.adaptiveEnabled).toBe(false)
    expect(snap.difficulty).toBe('hardcore')
    expect(snap.totalSteps).toBe(1)
    playNothing(session)
    expect(session.getSnapshot().effectiveBpm).toBe(120)
  })

  it('restarts the current phrase immediately on a miss in hardcore difficulty', () => {
    const session = new SheetMusicSession({ chart, difficulty: 'hardcore' })
    expect(session.getDifficulty()).toBe('hardcore')
    expect(session.getSnapshot().adaptiveEnabled).toBe(false)
    expect(session.getSnapshot().attemptNumber).toBe(1)

    // Advance just past the first chord's late window (well before end of 8-beat phrase)
    const missBeat = msToBeats(250, BPM)
    const outcomes = session.advance(missBeat)
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0].passed).toBe(false)
    expect(outcomes[0].transition).toBe('retry')
    expect(session.getSnapshot().attemptNumber).toBe(2)
    expect(session.getSnapshot().attemptStartBeat).toBeCloseTo(missBeat, 5)
  })
})
