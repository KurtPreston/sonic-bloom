import {
  type GrandStaffLayout,
  type LayoutChordGroup,
  type LayoutNote,
  type NoteJudgmentState,
  type StaffId,
  staffLinePosition,
} from './layout'

import { BASS_CLEF_PATH, BASS_CLEF_SCALE, TREBLE_CLEF_PATH, TREBLE_CLEF_SCALE } from './clefPaths'

export type ActiveHand = 'both' | 'right' | 'left'

export interface GrandStaffRenderState {
  readonly layout: GrandStaffLayout
  readonly width: number
  readonly height: number
  readonly judgments?: Readonly<Record<string, NoteJudgmentState>>
  readonly activeHand?: ActiveHand
  readonly playheadBeat?: number | null
  readonly pressedMidi?: readonly number[]
}

export interface StaffGeometry {
  readonly space: number
  readonly bottomY: Readonly<Record<StaffId, number>>
}

const COLORS = {
  background: '#080b14',
  staff: '#8fa3c4',
  ink: '#e8eefc',
  barline: '#5b6b8c',
  chunk: 'rgba(34, 211, 238, 0.10)',
  chunkEdge: 'rgba(34, 211, 238, 0.55)',
  playhead: '#22d3ee',
  label: '#9fb0cf',
  pressed: '#facc15',
  state: {
    upcoming: '#e8eefc',
    pending: '#22d3ee',
    perfect: '#4ade80',
    good: '#a3e635',
    miss: '#f87171',
  } satisfies Record<NoteJudgmentState, string>,
}

interface HandView {
  readonly layout: GrandStaffLayout
  readonly hand: ActiveHand
}

interface Head {
  readonly note: LayoutNote
  readonly color: string
}

interface Stem {
  readonly group: LayoutChordGroup
  readonly color: string
}

const DIM_ALPHA = 0.28

// Clef column: left inset, widest clef, then a gap so beat 0 and the playhead never touch the clefs
const CLEF_INSET = 0.9
const BASS_DOT_X = 2.05
export const CLEF_WIDTH = 72

// Space between the bass dots and beat 0
export function clefGap(space: number): number {
  return CLEF_WIDTH - CLEF_INSET * space - (BASS_DOT_X + 0.17) * space
}

// Vertical layout: a 4-space gap separates the staves, with room above for chord labels
export function staffGeometry(height: number): StaffGeometry {
  const space = Math.max(6, Math.min(14, height / 17))
  const trebleBottom = space * 4 + height * 0.14 + space * 2
  return {
    space,
    bottomY: { treble: trebleBottom, bass: trebleBottom + space * 4 + space * 4 },
  }
}

function yFor(geo: StaffGeometry, staff: StaffId, position: number): number {
  return geo.bottomY[staff] - (position * geo.space) / 2
}

function handAlpha(staff: StaffId, hand: ActiveHand): number {
  if (hand === 'both') {
    return 1
  }
  const active: StaffId = hand === 'right' ? 'treble' : 'bass'
  return staff === active ? 1 : DIM_ALPHA
}

function drawStaffLines(ctx: CanvasRenderingContext2D, geo: StaffGeometry, view: HandView): void {
  const { layout, hand } = view
  ctx.lineWidth = 1
  for (const staff of ['treble', 'bass'] as const) {
    ctx.globalAlpha = handAlpha(staff, hand)
    ctx.strokeStyle = COLORS.staff
    for (let line = 0; line < 5; line += 1) {
      const y = Math.round(yFor(geo, staff, line * 2)) + 0.5
      ctx.beginPath()
      ctx.moveTo(layout.left - CLEF_WIDTH, y)
      ctx.lineTo(layout.right, y)
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
  // Brace-style connector joins the staves at the left edge
  const top = yFor(geo, 'treble', 8)
  const bottom = yFor(geo, 'bass', 0)
  ctx.strokeStyle = COLORS.staff
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(layout.left - CLEF_WIDTH + 0.5, top)
  ctx.lineTo(layout.left - CLEF_WIDTH + 0.5, bottom)
  ctx.stroke()
}

function drawBarlines(ctx: CanvasRenderingContext2D, geo: StaffGeometry, layout: GrandStaffLayout): void {
  const top = yFor(geo, 'treble', 8)
  const bottom = yFor(geo, 'bass', 0)
  ctx.strokeStyle = COLORS.barline
  ctx.fillStyle = COLORS.label
  ctx.font = `600 ${Math.round(geo.space * 0.9)}px system-ui, sans-serif`
  ctx.textAlign = 'left'
  const last = layout.barlines.length - 1
  layout.barlines.forEach((bar, i) => {
    const x = Math.round(bar.x) + 0.5
    ctx.lineWidth = i === last ? 2.5 : 1.25
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
    ctx.stroke()
    // Measure numbers sit above the barline that opens each following measure
    if (i < last) {
      ctx.fillText(String(bar.measure + 1), x + 3, top - geo.space * 0.9)
    }
  })
  ctx.fillText('1', layout.left + 3, top - geo.space * 0.9)
}

function drawChunk(ctx: CanvasRenderingContext2D, geo: StaffGeometry, layout: GrandStaffLayout): void {
  if (!layout.chunk) {
    return
  }
  const top = yFor(geo, 'treble', 8) - geo.space * 3
  const bottom = yFor(geo, 'bass', 0) + geo.space * 2
  ctx.fillStyle = COLORS.chunk
  ctx.fillRect(layout.chunk.x0, top, layout.chunk.x1 - layout.chunk.x0, bottom - top)
  ctx.strokeStyle = COLORS.chunkEdge
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 4])
  ctx.strokeRect(layout.chunk.x0 + 0.5, top + 0.5, layout.chunk.x1 - layout.chunk.x0 - 1, bottom - top - 1)
  ctx.setLineDash([])
}

// Path2D is built lazily so the module still loads where it is unavailable (e.g. unit tests)
const pathCache = new Map<string, Path2D>()
function clefPath(source: string): Path2D {
  let path = pathCache.get(source)
  if (!path) {
    path = new Path2D(source)
    pathCache.set(source, path)
  }
  return path
}

// Filled Bravura outline, origin on the G line, scaled to the staff space
function drawTrebleClef(ctx: CanvasRenderingContext2D, geo: StaffGeometry, x: number): void {
  const s = geo.space
  ctx.save()
  ctx.translate(x, yFor(geo, 'treble', 2))
  ctx.scale(s * TREBLE_CLEF_SCALE, s * TREBLE_CLEF_SCALE)
  ctx.fill(clefPath(TREBLE_CLEF_PATH))
  ctx.restore()
}

// Bulb centers on the F line; the two dots sit in the spaces directly above and below it
function drawBassClef(ctx: CanvasRenderingContext2D, geo: StaffGeometry, x: number): void {
  const s = geo.space
  const fY = yFor(geo, 'bass', 6)
  ctx.save()
  ctx.translate(x, fY)
  ctx.scale(s * BASS_CLEF_SCALE, s * BASS_CLEF_SCALE)
  ctx.fill(clefPath(BASS_CLEF_PATH))
  ctx.restore()
  for (const dy of [-0.5, 0.5]) {
    ctx.beginPath()
    ctx.arc(x + s * BASS_DOT_X, fY + s * dy, s * 0.17, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawClefs(ctx: CanvasRenderingContext2D, geo: StaffGeometry, view: HandView): void {
  const { layout, hand } = view
  const x = layout.left - CLEF_WIDTH + CLEF_INSET * geo.space
  ctx.fillStyle = COLORS.ink
  ctx.globalAlpha = handAlpha('treble', hand)
  drawTrebleClef(ctx, geo, x)
  ctx.globalAlpha = handAlpha('bass', hand)
  drawBassClef(ctx, geo, x)
  ctx.globalAlpha = 1
}

function drawChordLabels(ctx: CanvasRenderingContext2D, geo: StaffGeometry, layout: GrandStaffLayout): void {
  ctx.fillStyle = COLORS.label
  ctx.font = `700 ${Math.round(geo.space * 1.15)}px system-ui, sans-serif`
  ctx.textAlign = 'left'
  const y = yFor(geo, 'treble', 8) - geo.space * 2.4
  for (const label of layout.chordLabels) {
    ctx.fillText(label.symbol, label.x + 2, y)
  }
}

function noteColor(note: LayoutNote, judgments: GrandStaffRenderState['judgments']): string {
  if (note.backing) {
    return COLORS.label
  }
  return COLORS.state[judgments?.[note.id] ?? 'upcoming']
}

function drawLedgers(ctx: CanvasRenderingContext2D, geo: StaffGeometry, note: LayoutNote): void {
  ctx.strokeStyle = COLORS.staff
  ctx.lineWidth = 1.25
  for (const p of note.ledgers) {
    const y = Math.round(yFor(geo, note.staff, p)) + 0.5
    ctx.beginPath()
    ctx.moveTo(note.x - geo.space * 1.05, y)
    ctx.lineTo(note.x + geo.space * 1.05, y)
    ctx.stroke()
  }
}

function drawNotehead(ctx: CanvasRenderingContext2D, geo: StaffGeometry, head: Head): void {
  const { note, color } = head
  const s = geo.space
  const cx = note.x + (note.displaced ? s * 1.05 : 0)
  const cy = yFor(geo, note.staff, note.position)
  const hollow = note.duration === 'whole' || note.duration === 'half'
  ctx.beginPath()
  ctx.ellipse(cx, cy, s * 0.66, s * 0.46, -0.35, 0, Math.PI * 2)
  if (hollow) {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.8
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
  if (note.accidental === 'sharp') {
    ctx.fillStyle = color
    ctx.font = `700 ${Math.round(s * 1.6)}px system-ui, sans-serif`
    ctx.textAlign = 'right'
    ctx.fillText('♯', note.x - s * 0.85, cy + s * 0.55)
  }
}

function drawMissMarker(ctx: CanvasRenderingContext2D, geo: StaffGeometry, note: LayoutNote): void {
  const s = geo.space
  const cx = note.x + (note.displaced ? s * 1.05 : 0)
  const cy = yFor(geo, note.staff, note.position)
  ctx.strokeStyle = COLORS.state.miss
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.95, cy - s * 0.95)
  ctx.lineTo(cx + s * 0.95, cy + s * 0.95)
  ctx.moveTo(cx + s * 0.95, cy - s * 0.95)
  ctx.lineTo(cx - s * 0.95, cy + s * 0.95)
  ctx.stroke()
}

function drawStem(ctx: CanvasRenderingContext2D, geo: StaffGeometry, stem: Stem): void {
  const { group, color } = stem
  if (!group.stem) {
    return
  }
  const s = geo.space
  const up = group.stem === 'up'
  const x = group.x + (up ? s * 0.62 : -s * 0.62)
  const anchor = up ? group.highPosition : group.lowPosition
  const tip = yFor(geo, group.staff, up ? Math.max(anchor + 7, 8) : Math.min(anchor - 7, 0))
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(x, yFor(geo, group.staff, up ? group.lowPosition : group.highPosition))
  ctx.lineTo(x, tip)
  if (group.duration === 'eighth') {
    const dir = up ? 1 : -1
    ctx.moveTo(x, tip)
    ctx.quadraticCurveTo(x + s * 1.2, tip + dir * s * 1.2, x + s * 0.7, tip + dir * s * 2.4)
  }
  ctx.stroke()
}

function groupColor(group: LayoutChordGroup, notes: Map<string, LayoutNote>, judgments: GrandStaffRenderState['judgments']): string {
  const first = notes.get(group.noteIds[0])
  return first ? noteColor(first, judgments) : COLORS.ink
}

function drawNotes(ctx: CanvasRenderingContext2D, geo: StaffGeometry, state: GrandStaffRenderState): void {
  const { layout, judgments } = state
  const hand = state.activeHand ?? 'both'
  const byId = new Map(layout.notes.map((n) => [n.id, n]))
  for (const group of layout.groups) {
    ctx.globalAlpha = handAlpha(group.staff, hand)
    drawStem(ctx, geo, { group, color: groupColor(group, byId, judgments) })
  }
  for (const note of layout.notes) {
    ctx.globalAlpha = handAlpha(note.staff, hand)
    drawLedgers(ctx, geo, note)
    drawNotehead(ctx, geo, { note, color: noteColor(note, judgments) })
    if (judgments?.[note.id] === 'miss') {
      drawMissMarker(ctx, geo, note)
    }
  }
  ctx.globalAlpha = 1
}

// Live pressed keys appear as amber markers in the margin just right of the clefs
function drawPressed(ctx: CanvasRenderingContext2D, geo: StaffGeometry, state: GrandStaffRenderState): void {
  const hand = state.activeHand ?? 'both'
  const x = state.layout.left - geo.space * 0.9
  ctx.fillStyle = COLORS.pressed
  for (const midi of state.pressedMidi ?? []) {
    const staff: StaffId = midi >= 60 ? 'treble' : 'bass'
    const y = yFor(geo, staff, staffLinePosition(midi, staff))
    ctx.globalAlpha = handAlpha(staff, hand)
    ctx.beginPath()
    ctx.moveTo(x - geo.space * 0.7, y)
    ctx.lineTo(x, y - geo.space * 0.45)
    ctx.lineTo(x, y + geo.space * 0.45)
    ctx.closePath()
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function drawPlayhead(ctx: CanvasRenderingContext2D, geo: StaffGeometry, state: GrandStaffRenderState): void {
  const beat = state.playheadBeat
  if (beat === null || beat === undefined) {
    return
  }
  const clamped = Math.max(0, Math.min(state.layout.totalBeats, beat))
  const x = state.layout.beatToX(clamped)
  const top = yFor(geo, 'treble', 8) - geo.space * 2
  const bottom = yFor(geo, 'bass', 0) + geo.space * 2
  ctx.strokeStyle = COLORS.playhead
  ctx.lineWidth = 2
  ctx.shadowColor = COLORS.playhead
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(x, top)
  ctx.lineTo(x, bottom)
  ctx.stroke()
  ctx.shadowBlur = 0
}

export function renderGrandStaff(ctx: CanvasRenderingContext2D, state: GrandStaffRenderState): void {
  const { layout, width, height } = state
  const hand = state.activeHand ?? 'both'
  const geo = staffGeometry(height)

  // Paint order: background, chunk, staves, clefs, barlines, notation, feedback, playhead
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, width, height)
  drawChunk(ctx, geo, layout)
  drawStaffLines(ctx, geo, { layout, hand })
  drawClefs(ctx, geo, { layout, hand })
  drawBarlines(ctx, geo, layout)
  drawChordLabels(ctx, geo, layout)
  drawNotes(ctx, geo, state)
  drawPressed(ctx, geo, state)
  drawPlayhead(ctx, geo, state)
}
