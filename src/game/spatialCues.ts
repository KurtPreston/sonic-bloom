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
  readonly showCues?: boolean
  readonly dpr?: number
}

// Offscreen cache for the static kit frame, pads, and labels so we skip 18+ text draws per frame
interface StaticKitCache {
  canvas: HTMLCanvasElement
  key: string
}

let staticKitCache: StaticKitCache | null = null

function getOrBuildStaticKitLayer({
  width,
  height,
  dpr,
  usedVoices,
  cacheKey,
}: {
  width: number
  height: number
  dpr: number
  usedVoices: ReadonlySet<DrumVoice>
  cacheKey: string
}): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null
  }
  if (staticKitCache && staticKitCache.key === cacheKey) {
    return staticKitCache.canvas
  }
  const offscreen = staticKitCache?.canvas ?? document.createElement('canvas')
  offscreen.width = Math.max(1, Math.round(width * dpr))
  offscreen.height = Math.max(1, Math.round(height * dpr))
  const octx = offscreen.getContext('2d')
  if (!octx) {
    return null
  }

  octx.save()
  octx.scale(dpr, dpr)
  octx.clearRect(0, 0, width, height)

  // Subtle kit stage frame
  octx.fillStyle = 'rgba(8, 13, 26, 0.72)'
  octx.strokeStyle = 'rgba(148, 178, 224, 0.18)'
  octx.lineWidth = 1
  octx.beginPath()
  octx.roundRect(1, 1, Math.max(1, width - 2), Math.max(1, height - 2), 12)
  octx.fill()
  octx.stroke()

  // Draw every drum in the kit: active voices in full color, inactive voices faded gray
  octx.textAlign = 'center'
  octx.textBaseline = 'middle'
  for (const info of DRUM_VOICES) {
    const isActive = usedVoices.has(info.voice)
    const pt = KIT_COORDS[info.voice]
    const cx = pt.x * width
    const cy = pt.y * height
    const r = padRadius(info.voice)
    const keyHint = formatShortKey(info.defaultKeyCodes[0] ?? '')

    octx.fillStyle = isActive ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.38)'
    octx.strokeStyle = isActive ? info.color : '#64748b'
    octx.globalAlpha = isActive ? 0.92 : 0.28
    octx.lineWidth = isActive ? 2 : 1.2
    octx.beginPath()
    octx.arc(cx, cy, r, 0, Math.PI * 2)
    octx.fill()
    octx.stroke()

    octx.fillStyle = isActive ? info.color : '#94a3b8'
    octx.globalAlpha = isActive ? 0.95 : 0.38
    octx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    octx.fillText(info.shortLabel, cx, cy - 5)

    octx.fillStyle = isActive ? '#f8fafc' : '#94a3b8'
    octx.globalAlpha = isActive ? 0.9 : 0.34
    octx.font = '800 9px ui-monospace, SFMono-Regular, Menlo, monospace'
    octx.fillText(keyHint, cx, cy + 7)
  }
  octx.restore()

  staticKitCache = { canvas: offscreen, key: cacheKey }
  return offscreen
}

// Anatomical top-down drum kit layout inside the docked kit viewport (0..1 normalized)
const KIT_COORDS: Readonly<Record<DrumVoice, { x: number; y: number }>> = {
  crash: { x: 0.19, y: 0.22 },
  'tom-high': { x: 0.4, y: 0.24 },
  'tom-mid': { x: 0.6, y: 0.24 },
  ride: { x: 0.81, y: 0.22 },
  'hihat-open': { x: 0.11, y: 0.54 },
  'hihat-closed': { x: 0.24, y: 0.66 },
  snare: { x: 0.39, y: 0.68 },
  kick: { x: 0.54, y: 0.78 },
  'tom-low': { x: 0.78, y: 0.66 },
}

const CUE_LOOKAHEAD_BEATS = 2.0

function formatShortKey(code: string): string {
  if (code === 'Space') {
    return 'SPC'
  }
  return code.startsWith('Key') ? code.slice(3) : code
}

function padRadius(voice: DrumVoice): number {
  return voice === 'kick' ? 23 : 19
}

// Hit-test pointer coordinates against the spatial drum kit pads for direct mouse/touch triggering
export function hitTestSpatialKit({
  x,
  y,
  width,
  height,
}: {
  x: number
  y: number
  width: number
  height: number
}): DrumVoice | null {
  let closest: DrumVoice | null = null
  let bestDist = Infinity

  for (const info of DRUM_VOICES) {
    const pt = KIT_COORDS[info.voice]
    const cx = pt.x * width
    const cy = pt.y * height
    const hitR = padRadius(info.voice) + 8
    const dist = Math.hypot(x - cx, y - cy)
    if (dist <= hitR && dist < bestDist) {
      bestDist = dist
      closest = info.voice
    }
  }

  return closest
}

// Draw the full top-down drum kit with keyboard labels, faded inactive drums, and live timing cues
export function renderSpatialKitCues({
  ctx,
  width,
  height,
  session,
  rawBeat,
  showCues = true,
  dpr = 1,
}: RenderSpatialCuesParams): void {
  ctx.save()
  ctx.clearRect(0, 0, width, height)

  const mode = session.getMode()
  const activeRun = session.getActiveRun()
  const songCompleted = session.tracker.isSongCompleted()
  const allActive = mode === 'jam' || songCompleted
  const usedVoices = allActive
    ? new Set<DrumVoice>(DRUM_VOICES.map((v) => v.voice))
    : new Set<DrumVoice>(
        activeRun.section.expectedDrums
          .filter((note) => note.role !== 'boss')
          .map((note) => note.voice),
      )

  // Blit cached static pad layer instead of re-rasterizing 9 circles + 18 labels every frame
  const voiceMask = allActive
    ? 'all'
    : DRUM_VOICES.map((v) => (usedVoices.has(v.voice) ? '1' : '0')).join('')
  const cacheKey = `${Math.round(width)}x${Math.round(height)}@${dpr.toFixed(2)}:${voiceMask}`
  const staticLayer = getOrBuildStaticKitLayer({
    width,
    height,
    dpr,
    usedVoices,
    cacheKey,
  })
  if (staticLayer) {
    ctx.drawImage(staticLayer, 0, 0, width, height)
  }

  // Render upcoming converging timing rings and chord links during Traversal/Boss when cues are enabled
  if (mode !== 'jam' && !songCompleted && showCues) {
    const upcoming: { note: ExpectedDrumNote; beatsUntil: number }[] = []
    const prevRun = session.getPreviousRun()
    const candidateRuns = prevRun ? [prevRun, activeRun] : [activeRun]

    for (const run of candidateRuns) {
      for (const note of run.section.expectedDrums) {
        if (note.role === 'boss') {
          continue
        }
        const key = `${run.runId}:${note.id}`
        if (session.hitNoteKeys.has(key) || session.missedNoteKeys.has(key)) {
          continue
        }
        const targetBeat = run.startBeat + note.beat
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
      ctx.globalAlpha = 1
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.18 + progress * 0.5).toFixed(2)})`
      ctx.lineWidth = 1.5
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      group.forEach((item, idx) => {
        const pt = KIT_COORDS[item.note.voice]
        const x = pt.x * width
        const y = pt.y * height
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
      const cx = pt.x * width
      const cy = pt.y * height
      const baseR = padRadius(note.voice)
      const clampedUntil = Math.max(0, beatsUntil)
      const ringR = baseR + (clampedUntil / CUE_LOOKAHEAD_BEATS) * 24
      const urgency = 1 - clampedUntil / CUE_LOOKAHEAD_BEATS

      ctx.strokeStyle = info.color
      ctx.globalAlpha = 0.25 + urgency * 0.75
      ctx.lineWidth = 1.8 + urgency * 2.2
      ctx.beginPath()
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  // Flash pad feedback on recent hits and boss telegraphs
  for (const pulse of session.pulses) {
    const pt = KIT_COORDS[pulse.voice]
    const cx = pt.x * width
    const cy = pt.y * height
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
    ctx.arc(cx, cy, padRadius(pulse.voice) + t * 12, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}
