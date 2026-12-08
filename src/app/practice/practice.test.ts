import { describe, expect, it } from 'vitest'
import { getLevelById, listLevelPacks, loadLevelProject } from '../../levels'
import { compileSongToChart } from '../../song'
import { importScoreFile, slugifyLevelId, uniqueImportedId } from './importedLevels'
import { DEFAULT_KEYBOARD_OCTAVE, clampKeyboardOctave, keyCodeToMidi, octaveShiftForCode } from './keyboardMap'
import { extractMxlScore } from './mxl'
import {
  PracticeController,
  buildJudgments,
  chunkToCanvasRange,
  currentHitStreak,
  listPracticeSections,
  type PracticeAudio,
} from './practiceController'

function fakeAudio() {
  const log = { clicks: [] as boolean[], started: [] as number[], stopped: [] as number[] }
  const audio: PracticeAudio = {
    click: (accented) => log.clicks.push(accented),
    startGuideNote: (midi) => log.started.push(midi),
    stopGuideNote: (midi) => log.stopped.push(midi),
    stopAll: () => undefined,
  }
  return { audio, log }
}

async function warmupChart() {
  const level = getLevelById('builtin-two-hand-warmup')!
  return compileSongToChart(await loadLevelProject(level))
}

describe('keyboard piano mapping', () => {
  it('maps home/top rows to chromatic notes relative to the octave', () => {
    expect(keyCodeToMidi('KeyA', DEFAULT_KEYBOARD_OCTAVE)).toBe(60)
    expect(keyCodeToMidi('KeyW', 4)).toBe(61)
    expect(keyCodeToMidi('KeyK', 4)).toBe(72)
    expect(keyCodeToMidi('KeyA', 3)).toBe(48)
    expect(keyCodeToMidi('KeyQ', 4)).toBeNull()
  })

  it('clamps octave shifts and recognizes octave keys', () => {
    expect(clampKeyboardOctave(99)).toBe(6)
    expect(clampKeyboardOctave(-3)).toBe(1)
    expect(octaveShiftForCode('KeyZ')).toBe(-1)
    expect(octaveShiftForCode('KeyX')).toBe(1)
    expect(octaveShiftForCode('KeyA')).toBe(0)
  })
})

describe('PracticeController', () => {
  it('counts in, clicks the metronome, plays guide notes, and grades notes', async () => {
    const chart = await warmupChart()
    expect(listPracticeSections(chart).length).toBeGreaterThan(0)
    const { audio, log } = fakeAudio()
    const controller = new PracticeController({ chart, audio })
    controller.updateSettings({ handLock: 'right' })

    // Ignored while paused
    expect(controller.noteOn(60)).toBeNull()

    controller.play()
    const bpm = controller.getSnapshot().effectiveBpm
    controller.tick((4 * 60) / bpm + 0.01)
    expect(log.clicks.length).toBeGreaterThanOrEqual(4)
    expect(log.clicks[0]).toBe(true)
    expect(controller.getBeat()).toBeGreaterThan(0)

    // Hit the first active right-hand chord at its beat
    const snap = controller.getSnapshot()
    const first = snap.clusters[0].cluster
    controller.tick((Math.max(0, first.beat) * 60) / bpm)
    for (const midi of first.midiNotes) {
      controller.noteOn(midi)
    }
    expect(controller.getSnapshot().hitClusters.map((c) => c.id)).toContain(first.id)
    expect(log.started.length).toBeGreaterThan(0)
  })

  it('restarts into another hand lock without losing settings', async () => {
    const chart = await warmupChart()
    const { audio } = fakeAudio()
    const controller = new PracticeController({ chart, audio })
    controller.updateSettings({ handLock: 'left', adaptiveEnabled: false, tempoOverrideBpm: 60 })
    controller.restart()
    const snapshot = controller.getSnapshot()
    expect(snapshot.handLock).toBe('left')
    expect(snapshot.adaptiveEnabled).toBe(false)
    expect(snapshot.effectiveBpm).toBe(60)
    expect(controller.isPlaying()).toBe(false)
    expect(controller.getBeat()).toBeLessThan(0)
  })

  it('derives judgments, streaks, and chunk ranges from snapshots', async () => {
    const chart = await warmupChart()
    const { audio } = fakeAudio()
    const controller = new PracticeController({ chart, audio })
    const snapshot = controller.getSnapshot()
    const section = controller.getCurrentSection()!
    const stream = section.instrumentStreams?.find((s) => s.role === 'player')
    const judgments = buildJudgments(snapshot, stream)
    expect(Object.values(judgments).every((state) => state === 'upcoming' || state === 'pending')).toBe(true)
    expect(currentHitStreak(snapshot)).toBe(0)
    expect(chunkToCanvasRange({ startMeasure: 2, lengthMeasures: 2, chunkIndex: 0, totalChunks: 2 })).toEqual({
      startMeasure: 2,
      endMeasure: 4,
    })
    expect(chunkToCanvasRange(null)).toBeUndefined()
  })
})

const SCORE_XML = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>`

// Build a single-entry zip with a raw-deflate payload
async function zipOf(name: string, text: string): Promise<ArrayBuffer> {
  const encoder = new TextEncoder()
  const plain = encoder.encode(text)
  const stream = new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  const nameBytes = encoder.encode(name)
  const localSize = 30 + nameBytes.length + data.length
  const centralSize = 46 + nameBytes.length
  const out = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(8, 8, true)
  view.setUint32(18, data.length, true)
  view.setUint32(22, plain.length, true)
  view.setUint16(26, nameBytes.length, true)
  out.set(nameBytes, 30)
  out.set(data, 30 + nameBytes.length)
  const c = localSize
  view.setUint32(c, 0x02014b50, true)
  view.setUint16(c + 10, 8, true)
  view.setUint32(c + 20, data.length, true)
  view.setUint32(c + 24, plain.length, true)
  view.setUint16(c + 28, nameBytes.length, true)
  out.set(nameBytes, c + 46)
  const e = localSize + centralSize
  view.setUint32(e, 0x06054b50, true)
  view.setUint16(e + 10, 1, true)
  view.setUint32(e + 12, centralSize, true)
  view.setUint32(e + 16, localSize, true)
  return out.buffer
}

describe('score import', () => {
  it('slugifies names and de-duplicates ids', () => {
    expect(slugifyLevelId('My Piece (v2).musicxml')).toBe('my-piece-v2')
    expect(slugifyLevelId('???.xml')).toBe('score')
    const taken = new Set(['import-a', 'import-a-2'])
    expect(uniqueImportedId('a', (id) => taken.has(id))).toBe('import-a-3')
  })

  it('unpacks a compressed .mxl archive', async () => {
    const xml = await extractMxlScore(await zipOf('score.xml', SCORE_XML))
    expect(xml).toBe(SCORE_XML)
  })

  it('registers imported files in a session pack without touching the built-in pack', async () => {
    const file = new File([SCORE_XML], 'Private Etude.musicxml')
    const level = await importScoreFile(file)
    expect(level.packId).toBe('imported-session')
    expect(getLevelById(level.id)?.title).toBe('Private Etude')
    const second = await importScoreFile(file)
    expect(second.id).not.toBe(level.id)
    const packs = listLevelPacks()
    expect(packs.find((pack) => pack.id === 'imported-session')?.levels).toHaveLength(2)
    expect(packs.find((pack) => pack.builtin)?.levels.some((l) => l.id === level.id)).toBe(false)
  })
})
