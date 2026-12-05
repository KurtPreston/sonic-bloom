import { DRUM_VOICE_BY_ID, type SongSection } from '../../music-core'
import type { GameSession } from '../gameSession'
import { computeBossHiHatOrigin, renderTraversalBossRig } from './bossRig'
import {
  BASE_PIXELS_PER_BEAT,
  computeChasmWidthBeats,
  computeTraversalCamera,
  encounterForVoice,
  formatBeatRulerLabel,
  formatObstacleBeatTag,
  isBossObstacleRevealed,
  type EncounterFrame,
} from './encounters'
import { renderSectionGate } from './gate'
import { renderEncounter, type EncounterState } from './obstacles'
import {
  renderBossPhaseBanner,
  renderJudgmentCallouts,
  renderPhraseOutcomeBanner,
} from './overlays'
import { renderRunner } from './runner'

export interface RenderTraversalParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly session: GameSession
  readonly rawBeat: number
  // Optional painter for a background stage (e.g. synth visuals) drawn behind the world
  readonly backdrop?: (ctx: CanvasRenderingContext2D) => void
  // Per-canvas smoothed camera; defaults to a shared instance for the main stage
  readonly camera?: TraversalCameraState
}

// Smoothly interpolated camera state so zooming out for 2-bar / 4-bar boss phrases feels cinematic
export interface TraversalCameraState {
  pixelsPerBeat: number
  runnerX: number
  bossLeadBeats: number
  lastWidth: number
  lastTimeMs: number
}

export function createTraversalCamera(): TraversalCameraState {
  return {
    pixelsPerBeat: BASE_PIXELS_PER_BEAT,
    runnerX: 0,
    bossLeadBeats: 4,
    lastWidth: 0,
    lastTimeMs: 0,
  }
}

const sharedCamera = createTraversalCamera()

function stepTraversalCamera({
  width,
  section,
  cameraState,
}: {
  width: number
  section: SongSection
  cameraState: TraversalCameraState
}): { readonly pixelsPerBeat: number; readonly runnerX: number; readonly bossLeadBeats: number } {
  const target = computeTraversalCamera({ width, section })
  const nowMs = typeof performance !== 'undefined' ? performance.now() : 0
  const widthChanged = Math.abs(width - cameraState.lastWidth) > 2

  if (cameraState.lastTimeMs === 0 || widthChanged) {
    cameraState.pixelsPerBeat = target.pixelsPerBeat
    cameraState.runnerX = target.runnerX
    cameraState.bossLeadBeats = target.bossLeadBeats
  } else {
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - cameraState.lastTimeMs) / 1000))
    const blend = 1 - Math.exp(-dtSec * 4.5)
    cameraState.pixelsPerBeat += (target.pixelsPerBeat - cameraState.pixelsPerBeat) * blend
    cameraState.runnerX += (target.runnerX - cameraState.runnerX) * blend
    cameraState.bossLeadBeats += (target.bossLeadBeats - cameraState.bossLeadBeats) * blend
  }

  cameraState.lastWidth = width
  cameraState.lastTimeMs = nowMs
  return {
    pixelsPerBeat: cameraState.pixelsPerBeat,
    runnerX: cameraState.runnerX,
    bossLeadBeats: cameraState.bossLeadBeats,
  }
}

interface SectionDrawSlice {
  readonly runId: number | null
  readonly section: SongSection
  readonly startBeat: number
  readonly preview: boolean
}

// Render the side-scrolling traversal world with section gates, crescendo glow, and previews
export function renderTraversalWorld({
  ctx,
  width,
  height,
  session,
  rawBeat,
  backdrop,
  camera: cameraState = sharedCamera,
}: RenderTraversalParams): void {
  const activeRun = session.getActiveRun()
  const prevRun = session.getPreviousRun()
  const projectedNext = session.getProjectedNextSection()
  const stats = session.getStats()
  const energy = stats.energy
  const intensity = activeRun.section.intensity
  const camera = stepTraversalCamera({ width, section: activeRun.section, cameraState })
  const pixelsPerBeat = camera.pixelsPerBeat
  const runnerX = camera.runnerX
  const bossLeadBeats = camera.bossLeadBeats
  const groundY = height * 0.72

  // Background horizon warms and brightens with both energy and song crescendo tier (0..3)
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  const midBlue = Math.round(24 + energy * 28 + intensity * 14)
  const midPurple = Math.round(16 + energy * 18 + intensity * 12)
  const midTeal = Math.round(18 + intensity * 10)
  bg.addColorStop(0, '#070a14')
  bg.addColorStop(0.62, `rgb(${midPurple}, ${midTeal + 6}, ${midBlue})`)
  bg.addColorStop(1, '#090e1c')
  if (backdrop) {
    backdrop(ctx)
  }
  ctx.save()
  ctx.globalAlpha = backdrop ? 0.4 : 1
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  const beatToX = (targetBeat: number): number =>
    runnerX + (targetBeat - rawBeat) * pixelsPerBeat

  const minVisibleBeat = rawBeat - runnerX / pixelsPerBeat - 2
  const maxVisibleBeat = rawBeat + (width - runnerX) / pixelsPerBeat + 2

  const cloudOrigin = computeBossHiHatOrigin({
    width,
    groundY,
    runnerX,
    pixelsPerBeat,
    leadBeats: bossLeadBeats,
    session,
    rawBeat,
  })

  const frame: EncounterFrame = {
    heroX: runnerX,
    groundY,
    ceilingY: Math.max(150, groundY - 250),
    pixelsPerBeat,
    chasmWidthBeats: computeChasmWidthBeats({
      timingPreset: session.getTimingPreset(),
      bpm: session.transport.getBpm(),
    }),
    cloudOrigin,
  }

  // Draw scrolling beat grid lines with illuminated measure downbeats and a 1 + 2 + 3 + 4 + ruler
  ctx.save()
  const firstHalfBeat = Math.floor(minVisibleBeat * 2)
  const lastHalfBeat = Math.ceil(maxVisibleBeat * 2)
  ctx.textAlign = 'center'
  for (let half = firstHalfBeat; half <= lastHalfBeat; half += 1) {
    const beat = half / 2
    const x = beatToX(beat)
    const isWhole = half % 2 === 0
    const beatInBar = ((beat % 4) + 4) % 4
    const isDownbeat = isWhole && beatInBar === 0

    if (isDownbeat) {
      // Soft illuminated downbeat pillar so beat 1 stands out immediately from sight alone
      const pillar = ctx.createLinearGradient(x, 60, x, groundY)
      pillar.addColorStop(0, 'rgba(56, 189, 248, 0.02)')
      pillar.addColorStop(1, `rgba(56, 189, 248, ${(0.18 + energy * 0.14).toFixed(2)})`)
      ctx.fillStyle = pillar
      ctx.fillRect(x - 10, 60, 20, groundY - 60)

      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.38 + energy * 0.25).toFixed(2)})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, 60)
      ctx.lineTo(x, groundY)
      ctx.stroke()
    } else if (isWhole) {
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.11)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, 80)
      ctx.lineTo(x, groundY)
      ctx.stroke()
    } else {
      // Subtle tick for eighth-note "+" upbeats near the ground
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, groundY - 10)
      ctx.lineTo(x, groundY)
      ctx.stroke()
    }

    // Rhythmic count ruler ("1", "+", "2", "+", "3", "+", "4", "+") directly under the ground
    const rulerLabel = formatBeatRulerLabel(beatInBar)
    ctx.font = isDownbeat
      ? '800 13px ui-monospace, SFMono-Regular, Menlo, monospace'
      : isWhole
        ? '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
        : '600 10px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillStyle = isDownbeat
      ? 'rgba(125, 211, 252, 0.92)'
      : isWhole
        ? 'rgba(203, 213, 225, 0.72)'
        : 'rgba(148, 163, 184, 0.55)'
    ctx.fillText(rulerLabel, x, groundY + 42)
  }
  ctx.restore()

  // Assemble visible slices: trailing previous run, live active run, and soft preview of next
  const slices: SectionDrawSlice[] = []
  if (prevRun && prevRun.endBeat >= minVisibleBeat) {
    slices.push({
      runId: prevRun.runId,
      section: prevRun.section,
      startBeat: prevRun.startBeat,
      preview: false,
    })
  }
  slices.push({
    runId: activeRun.runId,
    section: activeRun.section,
    startBeat: activeRun.startBeat,
    preview: false,
  })
  if (activeRun.endBeat <= maxVisibleBeat) {
    slices.push({
      runId: null,
      section: projectedNext,
      startBeat: activeRun.endBeat,
      preview: true,
    })
  }

  // Draw harmony chord terrain blocks and drum world features across visible slices
  for (const slice of slices) {
    const alphaScale = slice.preview ? 0.55 : 1

    for (const chord of slice.section.chords) {
      const startBeat = slice.startBeat + chord.beat
      const x1 = beatToX(startBeat)
      const x2 = beatToX(startBeat + chord.durationBeats)
      if (x2 < 0 || x1 > width) {
        continue
      }

      ctx.save()
      ctx.fillStyle = chord.color
      ctx.globalAlpha = (0.1 + energy * 0.12 + slice.section.intensity * 0.025) * alphaScale
      ctx.fillRect(x1 + 3, groundY, Math.max(0, x2 - x1 - 6), height - groundY)

      ctx.strokeStyle = chord.color
      ctx.globalAlpha = (0.45 + energy * 0.45) * alphaScale
      ctx.lineWidth = 3 + slice.section.intensity * 0.5
      ctx.beginPath()
      ctx.moveTo(x1 + 3, groundY)
      ctx.lineTo(x2 - 3, groundY)
      ctx.stroke()

      ctx.fillStyle = chord.color
      ctx.globalAlpha = 0.7 * alphaScale
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillText(chord.symbol, x1 + 14, groundY + 24)
      ctx.restore()
    }

    // Draw each player note as its drum's threat, posed to arrive on the beat
    slice.section.expectedDrums.forEach((note) => {
      if (note.role === 'boss') {
        return
      }
      // Once the boss is defeated, stop spawning new boss obstacles on the victory cruise
      if (session.bossDefeatedAgeSec !== null && slice.section.boss && slice.startBeat >= activeRun.startBeat) {
        return
      }
      // Hide boss obstacles until the boss actually plays their call beat
      if (
        slice.section.boss &&
        (slice.preview ||
          !isBossObstacleRevealed({
            section: slice.section,
            startBeat: slice.startBeat,
            noteBeat: note.beat,
            rawBeat,
          }))
      ) {
        return
      }
      // Hide storm clouds until their launch lead beat so they always shoot directly from Claus's hi-hat
      const sliceLaunchBeat =
        slice.section.boss && slice.section.kind === 'call-response'
          ? Math.max(4, slice.section.phraseMeasures * 4)
          : 4
      const beatsUntil = slice.startBeat + note.beat - rawBeat
      if (
        cloudOrigin &&
        (note.voice === 'hihat-closed' || note.voice === 'hihat-open') &&
        beatsUntil > sliceLaunchBeat + 0.08
      ) {
        return
      }
      const x = beatToX(slice.startBeat + note.beat)
      if (x < -160 || x > width + 160) {
        return
      }
      const key = slice.runId !== null ? `${slice.runId}:${note.id}` : ''
      const state: EncounterState = key !== '' && session.hitNoteKeys.has(key)
        ? 'hit'
        : key !== '' && session.missedNoteKeys.has(key)
          ? 'missed'
          : 'pending'
      const kind = encounterForVoice(note.voice)
      if (!kind) {
        renderGenericNote({ ctx, x, y: groundY - 92, color: DRUM_VOICE_BY_ID[note.voice].color })
        return
      }
      renderEncounter({
        ctx,
        kind,
        beatsUntil,
        frame: { ...frame, cloudLaunchBeat: sliceLaunchBeat },
        state,
        variant: Math.round(note.beat * 2),
        alpha: alphaScale,
      })
      if (state === 'pending' && beatsUntil >= -0.15) {
        renderObstacleBeatTag({
          ctx,
          x,
          y: groundY + 18,
          tag: formatObstacleBeatTag(note.beat),
          color: DRUM_VOICE_BY_ID[note.voice].color,
          alpha: alphaScale,
        })
      }
    })
  }

  // Draw glowing Section Gate Arch at the end of the active section while still progressing
  if (!session.tracker.isSongCompleted()) {
    renderSectionGate({ ctx, activeRun, gateX: beatToX(activeRun.endBeat), groundY, width })
  }

  // Draw cloud-launch gust at Claus's off-screen/peeking hi-hat position before he wheels on screen
  if (cloudOrigin && !activeRun.section.boss) {
    renderOffscreenCloudGust({
      ctx,
      originX: Math.min(width - 6, cloudOrigin.x),
      originY: cloudOrigin.y,
      session,
    })
  }

  // Draw the rolling boss rig ahead of the hero during (and approaching) boss sections
  renderTraversalBossRig({
    ctx,
    width,
    groundY,
    runnerX,
    pixelsPerBeat,
    leadBeats: bossLeadBeats,
    session,
    rawBeat,
  })

  // Draw the musical runner, then judgment callouts, boss phase cue, and phrase banner
  const runnerY = renderRunner({ ctx, session, runnerX, groundY, pixelsPerBeat })
  renderJudgmentCallouts({ ctx, x: runnerX, y: runnerY - 36, session })
  renderBossPhaseBanner({ ctx, width, y: 42, session, rawBeat })
  renderPhraseOutcomeBanner({ ctx, width, y: height * 0.27, session })
}

// Dramatic cyan puff + shockwave at Claus's off-screen/peeking hi-hat whenever he launches a cloud
function renderOffscreenCloudGust({
  ctx,
  originX,
  originY,
  session,
}: {
  ctx: CanvasRenderingContext2D
  originX: number
  originY: number
  session: GameSession
}): void {
  const color = DRUM_VOICE_BY_ID['hihat-closed'].color
  for (const pulse of session.pulses) {
    if (
      pulse.grade !== 'boss-call' ||
      (pulse.voice !== 'hihat-closed' && pulse.voice !== 'hihat-open')
    ) {
      continue
    }
    const progress = Math.min(1, pulse.ageSec / pulse.durationSec)
    const fade = 1 - progress

    ctx.save()
    ctx.strokeStyle = color
    ctx.globalAlpha = fade * 0.75
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(originX, originY, 16 + progress * 44, Math.PI * 0.55, Math.PI * 1.45)
    ctx.stroke()

    // Puff + wind streaks shooting up-and-left from the hi-hat toward the sky lane
    ctx.fillStyle = color
    ctx.globalAlpha = fade * 0.5
    ctx.beginPath()
    ctx.arc(originX - progress * 26, originY - progress * 22, 14 * fade + 4, 0, Math.PI * 2)
    ctx.fill()

    ctx.lineCap = 'round'
    ctx.globalAlpha = fade * 0.7
    ctx.lineWidth = 2
    for (const dy of [-12, 0, 12]) {
      ctx.beginPath()
      ctx.moveTo(originX - 8 - progress * 16, originY + dy - progress * 8)
      ctx.lineTo(originX - 42 - progress * 64, originY + dy - 16 - progress * 22)
      ctx.stroke()
    }
    ctx.restore()
  }
}

// Compact beat-position badge ("1", "2+", "3") under approaching obstacles to eliminate beat-seeking
function renderObstacleBeatTag({
  ctx,
  x,
  y,
  tag,
  color,
  alpha,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  y: number
  tag: string
  color: string
  alpha: number
}): void {
  ctx.save()
  ctx.globalAlpha = 0.9 * alpha
  ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace'
  const w = Math.max(20, ctx.measureText(tag).width + 10)
  const h = 16
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
  ctx.strokeStyle = color
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.roundRect(x - w * 0.5, y - h * 0.5, w, h, 999)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.textAlign = 'center'
  ctx.fillText(tag, x, y + 3.5)
  ctx.restore()
}

// Fallback marker for voices without an encounter yet (toms, ride)
function renderGenericNote({
  ctx,
  x,
  y,
  color,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  y: number
  color: string
}): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.globalAlpha = 0.85
  ctx.beginPath()
  ctx.arc(x, y, 6.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}
