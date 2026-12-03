import { DRUM_VOICE_BY_ID, type SongSection } from '../../music-core'
import type { GameSession } from '../gameSession'
import { renderTraversalBossRig } from './bossRig'
import { encounterForVoice, isBossObstacleRevealed, type EncounterFrame } from './encounters'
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
}

const PIXELS_PER_BEAT = 165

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
}: RenderTraversalParams): void {
  const activeRun = session.getActiveRun()
  const prevRun = session.getPreviousRun()
  const projectedNext = session.getProjectedNextSection()
  const stats = session.getStats()
  const energy = stats.energy
  const intensity = activeRun.section.intensity
  const runnerX = width * 0.24
  const groundY = height * 0.62

  // Background horizon warms and brightens with both energy and song crescendo tier (0..3)
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  const midBlue = Math.round(24 + energy * 28 + intensity * 14)
  const midPurple = Math.round(16 + energy * 18 + intensity * 12)
  const midTeal = Math.round(18 + intensity * 10)
  bg.addColorStop(0, '#070a14')
  bg.addColorStop(0.62, `rgb(${midPurple}, ${midTeal + 6}, ${midBlue})`)
  bg.addColorStop(1, '#090e1c')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const beatToX = (targetBeat: number): number =>
    runnerX + (targetBeat - rawBeat) * PIXELS_PER_BEAT

  const minVisibleBeat = rawBeat - runnerX / PIXELS_PER_BEAT - 2
  const maxVisibleBeat = rawBeat + (width - runnerX) / PIXELS_PER_BEAT + 2

  const frame: EncounterFrame = {
    heroX: runnerX,
    groundY,
    ceilingY: Math.max(150, groundY - 250),
    pixelsPerBeat: PIXELS_PER_BEAT,
  }

  // Draw scrolling beat grid lines
  ctx.save()
  const firstGridBeat = Math.floor(minVisibleBeat)
  const lastGridBeat = Math.ceil(maxVisibleBeat)
  for (let beat = firstGridBeat; beat <= lastGridBeat; beat += 1) {
    const x = beatToX(beat)
    const isBar = ((beat % 4) + 4) % 4 === 0
    ctx.strokeStyle = isBar
      ? `rgba(147, 197, 253, ${(0.16 + energy * 0.12).toFixed(2)})`
      : 'rgba(147, 197, 253, 0.05)'
    ctx.lineWidth = isBar ? 1.5 : 1
    ctx.beginPath()
    ctx.moveTo(x, 60)
    ctx.lineTo(x, groundY)
    ctx.stroke()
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
      const beatsUntil = slice.startBeat + note.beat - rawBeat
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
      renderEncounter({ ctx, kind, beatsUntil, frame, state, variant: Math.round(note.beat * 2), alpha: alphaScale })
    })
  }

  // Draw glowing Section Gate Arch at the end of the active section
  renderSectionGate({ ctx, activeRun, gateX: beatToX(activeRun.endBeat), groundY, width })

  // Draw the rolling boss rig ahead of the hero during (and approaching) boss sections
  renderTraversalBossRig({
    ctx,
    width,
    groundY,
    runnerX,
    pixelsPerBeat: PIXELS_PER_BEAT,
    session,
    rawBeat,
  })

  // Draw the musical runner, then judgment callouts, boss phase cue, and phrase banner
  const runnerY = renderRunner({ ctx, session, runnerX, groundY, pixelsPerBeat: PIXELS_PER_BEAT })
  renderJudgmentCallouts({ ctx, x: runnerX, y: runnerY - 36, session })
  renderBossPhaseBanner({ ctx, width, y: 42, session, rawBeat })
  renderPhraseOutcomeBanner({ ctx, width, y: height * 0.27, session })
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
