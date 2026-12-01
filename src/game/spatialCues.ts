import {
  DRUM_VOICES,
  DRUM_VOICE_BY_ID,
  type DrumVoice,
  type ExpectedDrumNote,
} from '../music-core'
import type { GameSession } from './gameSession'

export interface RenderSpatialCuesParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly session: GameSession
  readonly rawBeat: number
}

// Compact top-down spatial kit layout anchored in the lower-center safe zone
const KIT_COORDS: Readonly<Record<DrumVoice, { x: number; y: number }>> = {
  crash: { x: 0.22, y: 0.16 },
  ride: { x: 0.78, y: 0.16 },
  'tom-high': { x: 0.42, y: 0.26 },
  'tom-mid': { x: 0.58, y: 0.26 },
  'hihat-open': { x: 0.14, y: 0.46 },
  'hihat-closed': { x: 0.18, y: 0.62 },
  snare: { x: 0.36, y: 0.66 },
  kick: { x: 0.5, y: 0.84 },
  'tom-low': { x: 0.78, y: 0.64 },
}

const CUE_LOOKAHEAD_BEATS = 2.0

// Draw instrument-shaped spatial drum cues with converging timing rings and simultaneous-hit links
export function renderSpatialKitCues({
  ctx,
  width,
  height,
  session,
  rawBeat,
}: RenderSpatialCuesParams): void {
  const fixture = session.getFixture()
  const panelW = Math.min(340, width * 0.44)
  const panelH = Math.min(185, height * 0.27)
  const panelX = (width - panelW) * 0.5
  const panelY = height - panelH - 118

  ctx.save()

  // Subtle translucent kit backdrop so prompts stay legible over the animated world
  ctx.fillStyle = 'rgba(8, 12, 24, 0.56)'
  ctx.strokeStyle = 'rgba(148, 178, 224, 0.22)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(panelX, panelY, panelW, panelH, 14)
  ctx.fill()
  ctx.stroke()

  // Determine which voices are actually used by the current fixture
  const usedVoices = new Set<DrumVoice>(
    fixture.expectedDrums.map((note) => note.voice),
  )

  // Draw dormant kit pad targets
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const info of DRUM_VOICES) {
    if (!usedVoices.has(info.voice)) {
      continue
    }
    const pt = KIT_COORDS[info.voice]
    const cx = panelX + pt.x * panelW
    const cy = panelY + pt.y * panelH
    const r = info.voice === 'kick' ? 20 : 16

    ctx.strokeStyle = info.color
    ctx.globalAlpha = 0.38
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = info.color
    ctx.globalAlpha = 0.72
    ctx.fillText(info.shortLabel, cx, cy)
  }

  // Gather upcoming player notes within the lookahead window
  const upcoming: { note: ExpectedDrumNote; beatsUntil: number }[] = []
  const startLoop = Math.max(0, Math.floor(Math.max(0, rawBeat) / fixture.totalBeats))
  const endLoop = Math.floor((rawBeat + CUE_LOOKAHEAD_BEATS) / fixture.totalBeats)

  for (let loop = startLoop; loop <= endLoop; loop += 1) {
    for (const note of fixture.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      const key = `${loop}:${note.id}`
      if (session.hitNoteKeys.has(key) || session.missedNoteKeys.has(key)) {
        continue
      }
      const targetBeat = loop * fixture.totalBeats + note.beat
      const beatsUntil = targetBeat - rawBeat
      if (beatsUntil >= -0.15 && beatsUntil <= CUE_LOOKAHEAD_BEATS) {
        upcoming.push({ note, beatsUntil })
      }
    }
  }

  // Connect simultaneous upcoming hits with a dashed chord line so multi-limb hits stand out
  const byBeat = new Map<number, typeof upcoming>()
  for (const item of upcoming) {
    const bucket = Math.round(item.note.beat * 16)
    const list = byBeat.get(bucket) ?? []
    list.push(item)
    byBeat.set(bucket, list)
  }

  for (const group of byBeat.values()) {
    if (group.length < 2) {
      continue
    }
    const progress = 1 - Math.max(0, group[0].beatsUntil) / CUE_LOOKAHEAD_BEATS
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.15 + progress * 0.45).toFixed(2)})`
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    group.forEach((item, idx) => {
      const pt = KIT_COORDS[item.note.voice]
      const x = panelX + pt.x * panelW
      const y = panelY + pt.y * panelH
      if (idx === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    })
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Draw converging anticipation rings on each pad
  for (const { note, beatsUntil } of upcoming) {
    const pt = KIT_COORDS[note.voice]
    const info = DRUM_VOICE_BY_ID[note.voice]
    const cx = panelX + pt.x * panelW
    const cy = panelY + pt.y * panelH
    const baseR = note.voice === 'kick' ? 20 : 16
    const clampedUntil = Math.max(0, beatsUntil)
    const ringR = baseR + (clampedUntil / CUE_LOOKAHEAD_BEATS) * 34
    const urgency = 1 - clampedUntil / CUE_LOOKAHEAD_BEATS

    ctx.strokeStyle = info.color
    ctx.globalAlpha = 0.25 + urgency * 0.75
    ctx.lineWidth = 1.8 + urgency * 2.4
    ctx.beginPath()
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Flash pad feedback on recent hits and boss telegraphs
  for (const pulse of session.pulses) {
    const pt = KIT_COORDS[pulse.voice]
    const cx = panelX + pt.x * panelW
    const cy = panelY + pt.y * panelH
    const t = Math.min(1, pulse.ageSec / pulse.durationSec)
    const color =
      pulse.grade === 'perfect'
        ? '#34d399'
        : pulse.grade === 'good'
          ? '#fbbf24'
          : pulse.grade === 'miss'
            ? '#f87171'
            : pulse.grade === 'boss-call'
              ? '#c084fc'
              : DRUM_VOICE_BY_ID[pulse.voice].color

    ctx.fillStyle = color
    ctx.globalAlpha = (1 - t) * 0.45
    ctx.beginPath()
    ctx.arc(cx, cy, 18 + t * 14, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}
