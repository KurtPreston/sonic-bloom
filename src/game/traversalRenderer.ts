import { DRUM_VOICE_BY_ID, type SongSection } from '../music-core'
import type { GameSession } from './gameSession'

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

    for (const note of slice.section.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      const targetBeat = slice.startBeat + note.beat
      const x = beatToX(targetBeat)
      if (x < -80 || x > width + 80) {
        continue
      }

      const key = slice.runId !== null ? `${slice.runId}:${note.id}` : ''
      const isHit = key !== '' && session.hitNoteKeys.has(key)
      const isMissed = key !== '' && session.missedNoteKeys.has(key)
      const isShattered = key !== '' && session.shatteredNoteKeys.has(key)
      const color = DRUM_VOICE_BY_ID[note.voice].color

      ctx.save()
      if (note.voice === 'kick') {
        ctx.fillStyle = isHit ? '#34d399' : isMissed ? '#ef4444' : color
        ctx.globalAlpha = (isHit ? 0.95 : 0.78) * alphaScale
        ctx.beginPath()
        ctx.roundRect(x - 16, groundY - 8, 32, 10, 4)
        ctx.fill()

        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.globalAlpha = (isHit ? 0.35 : 0.7) * alphaScale
        ctx.beginPath()
        ctx.moveTo(x - 8, groundY - 16)
        ctx.lineTo(x, groundY - 24)
        ctx.lineTo(x + 8, groundY - 16)
        ctx.stroke()
      } else if (note.voice === 'snare') {
        if (isShattered) {
          ctx.strokeStyle = '#ffd166'
          ctx.globalAlpha = 0.35
          ctx.lineWidth = 1.5
          for (let i = -1; i <= 1; i += 1) {
            ctx.beginPath()
            ctx.moveTo(x + i * 10, groundY - 40)
            ctx.lineTo(x + i * 18, groundY - 58)
            ctx.stroke()
          }
        } else {
          ctx.fillStyle = isMissed ? '#ef4444' : color
          ctx.globalAlpha = (isMissed ? 0.45 : 0.82) * alphaScale
          ctx.beginPath()
          ctx.moveTo(x, groundY - 68)
          ctx.lineTo(x + 12, groundY - 34)
          ctx.lineTo(x, groundY)
          ctx.lineTo(x - 12, groundY - 34)
          ctx.closePath()
          ctx.fill()
        }
      } else if (note.voice === 'hihat-closed' || note.voice === 'hihat-open') {
        const orbY = groundY - 92
        ctx.fillStyle = isHit ? '#a9f5f8' : isMissed ? '#64748b' : color
        ctx.globalAlpha = (isHit ? 0.25 : 0.85) * alphaScale
        ctx.beginPath()
        ctx.arc(x, orbY, isHit ? 4 : 6.5, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  // Draw glowing Section Gate Arch at the end of the active section
  const gateX = beatToX(activeRun.endBeat)
  if (gateX >= -40 && gateX <= width + 40) {
    const requiredHits = Math.ceil(
      activeRun.totalExpected * activeRun.section.passThreshold,
    )
    const passingNow = activeRun.hits >= requiredHits
    const gateColor = passingNow ? '#34d399' : '#fbbf24'

    ctx.save()
    ctx.strokeStyle = gateColor
    ctx.lineWidth = 3
    ctx.globalAlpha = 0.85
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.moveTo(gateX, 145)
    ctx.lineTo(gateX, groundY)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = gateColor
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    const gateLabel = passingNow
      ? `PASSING ✓ (${activeRun.hits}/${activeRun.totalExpected})`
      : `GATE · ${activeRun.hits}/${requiredHits} TO ADVANCE`
    ctx.fillText(gateLabel, gateX, 136)
    ctx.restore()
  }

  // Draw the musical runner with kick jump arc, snare slash, and hi-hat shield aura
  const jumpProgress =
    session.runnerJumpAgeSec !== null
      ? Math.min(1, session.runnerJumpAgeSec / 0.52)
      : null
  const jumpHeight =
    jumpProgress !== null ? Math.sin(jumpProgress * Math.PI) * 76 : 0
  const runnerY = groundY - 22 - jumpHeight

  ctx.save()
  if (session.runnerShieldGlow > 0.02) {
    ctx.strokeStyle = '#5ce1e6'
    ctx.globalAlpha = session.runnerShieldGlow * 0.75
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(runnerX, runnerY, 26 + session.runnerShieldGlow * 8, 0, Math.PI * 2)
    ctx.stroke()
  }

  if (session.snareSlashAgeSec !== null) {
    const slashT = Math.min(1, session.snareSlashAgeSec / 0.28)
    ctx.strokeStyle = '#ffd166'
    ctx.globalAlpha = (1 - slashT) * 0.95
    ctx.lineWidth = 4 * (1 - slashT * 0.5)
    ctx.beginPath()
    ctx.arc(runnerX + 18 + slashT * 36, runnerY, 24 + slashT * 14, -0.9, 0.9)
    ctx.stroke()
  }

  ctx.translate(runnerX, runnerY)
  ctx.rotate(jumpProgress !== null ? jumpProgress * Math.PI * 0.5 : 0)
  ctx.fillStyle = stats.failed ? '#f87171' : '#f8fafc'
  ctx.strokeStyle = '#5ce1e6'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(0, -16)
  ctx.lineTo(16, 0)
  ctx.lineTo(0, 16)
  ctx.lineTo(-16, 0)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  renderJudgmentCallouts({ ctx, x: runnerX, y: runnerY - 36, session })
  renderPhraseOutcomeBanner({ ctx, width, y: height * 0.27, session })
}

export function renderJudgmentCallouts({
  ctx,
  x,
  y,
  session,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  y: number
  session: GameSession
}): void {
  ctx.save()
  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  for (const callout of session.callouts) {
    const t = Math.min(1, callout.ageSec / callout.durationSec)
    ctx.globalAlpha = 1 - t
    ctx.fillStyle = callout.color
    ctx.fillText(callout.text, x, y - t * 28)
  }
  ctx.restore()
}

// Render an explicit, animated PASS / RETRY / SONG COMPLETE banner on canvas
export function renderPhraseOutcomeBanner({
  ctx,
  width,
  y,
  session,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  y: number
  session: GameSession
}): void {
  const banner = session.outcomeBanner
  if (!banner) {
    return
  }

  const { outcome, ageSec, durationSec } = banner
  const fadeIn = Math.min(1, ageSec / 0.16)
  const fadeOut = Math.min(1, (durationSec - ageSec) / 0.35)
  const alpha = Math.max(0, Math.min(fadeIn, fadeOut))

  const isPass = outcome.status === 'passed'
  const isComplete = outcome.status === 'song-complete'
  const accent = isComplete ? '#fde047' : isPass ? '#34d399' : '#fbbf24'
  const bgColor = isComplete
    ? 'rgba(20, 42, 32, 0.9)'
    : isPass
      ? 'rgba(10, 36, 30, 0.88)'
      : 'rgba(46, 26, 14, 0.9)'

  const headline = isComplete
    ? `SONG COMPLETE · FULL BLOOM!`
    : isPass
      ? `PHRASE PASSED → ADVANCING TO ${outcome.nextSectionTitle?.toUpperCase() ?? 'NEXT'} (${outcome.nextSectionMeasures ?? 0} BARS)`
      : `RETRYING ${outcome.sectionTitle.toUpperCase()} · ATTEMPT ${outcome.attemptNumber + 1}`

  const detail = isComplete
    ? `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Keep grooving or hit Restart`
    : isPass
      ? `${outcome.sectionTitle} cleared · ${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%)`
      : `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Need ${outcome.requiredPct}% to advance`

  ctx.save()
  ctx.globalAlpha = alpha
  const boxW = Math.min(540, width - 40)
  const boxH = 56
  const boxX = (width - boxW) * 0.5
  const boxY = y - boxH * 0.5 - (1 - fadeIn) * 10

  ctx.fillStyle = bgColor
  ctx.strokeStyle = accent
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(boxX, boxY, boxW, boxH, 14)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.fillStyle = accent
  ctx.font = '800 14px ui-sans-serif, system-ui, sans-serif'
  ctx.fillText(headline, width * 0.5, boxY + 24)

  ctx.fillStyle = '#e2e8f0'
  ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(detail, width * 0.5, boxY + 43)
  ctx.restore()
}
