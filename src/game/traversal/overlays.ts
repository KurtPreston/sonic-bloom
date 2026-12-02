import type { GameSession } from '../gameSession'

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
