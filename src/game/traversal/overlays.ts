import type { GameSession } from '../gameSession'
import { getBossCallResponsePhase } from './encounters'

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
  const isEnteringIsolation = outcome.isolationTransition === 'entered'
  const accent = isComplete
    ? '#fde047'
    : isEnteringIsolation
      ? '#38bdf8'
      : isPass
        ? '#34d399'
        : '#fbbf24'
  const bgColor = isComplete
    ? 'rgba(20, 42, 32, 0.9)'
    : isEnteringIsolation
      ? 'rgba(14, 30, 52, 0.92)'
      : isPass
        ? 'rgba(10, 36, 30, 0.88)'
        : 'rgba(46, 26, 14, 0.9)'

  let headline: string
  let detail: string

  // Format encouraging isolation messages when auto-simplifying or weaving layers back together
  if (outcome.isolationTransition === 'entered' && outcome.nextIsolation) {
    const nextIso = outcome.nextIsolation
    headline = `FOCUS MODE · ${nextIso.label.toUpperCase()} (${nextIso.stepIndex + 1}/${nextIso.totalSteps})`
    detail = `Backing plays the rest · nail ${nextIso.label} to build back up`
  } else if (outcome.isolationTransition === 'step-advanced' && outcome.nextIsolation) {
    const nextIso = outcome.nextIsolation
    headline = `LAYER CLEARED → NEXT: ${nextIso.label.toUpperCase()} (${nextIso.stepIndex + 1}/${nextIso.totalSteps})`
    detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Adding the next piece`
  } else if (outcome.isolationTransition === 'weaving-back') {
    headline = `LAYERS READY → WEAVING BACK FULL ${outcome.sectionTitle.toUpperCase()}`
    detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Put it all together!`
  } else if (outcome.isolationTransition === 'retrying-step' && outcome.isolation) {
    const iso = outcome.isolation
    headline = `KEEP PRACTICING ${iso.label.toUpperCase()} · STEP ${iso.stepIndex + 1}/${iso.totalSteps}`
    detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Need ${outcome.requiredPct}% to add the next layer`
  } else if (isComplete) {
    headline = `SONG COMPLETE · FULL BLOOM!`
    detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Keep grooving or hit Restart`
  } else if (isPass) {
    headline = `PHRASE PASSED → ADVANCING TO ${outcome.nextSectionTitle?.toUpperCase() ?? 'NEXT'} (${outcome.nextSectionMeasures ?? 0} BARS)`
    detail = `${outcome.sectionTitle} cleared · ${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%)`
  } else {
    headline = `RETRYING ${outcome.sectionTitle.toUpperCase()} · ATTEMPT ${outcome.attemptNumber + 1}`
    detail = `${outcome.hits}/${outcome.total} hits (${outcome.accuracyPct}%) · Need ${outcome.requiredPct}% to advance`
  }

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

// Render a clear LISTEN / YOUR TURN phase cue pill during Traversal boss call-and-response sections
export function renderBossPhaseBanner({
  ctx,
  width,
  y,
  session,
  rawBeat,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  y: number
  session: GameSession
  rawBeat: number
}): void {
  const activeRun = session.getActiveRun()
  const boss = activeRun.section.boss
  if (
    !boss ||
    rawBeat < activeRun.startBeat ||
    session.bossDefeatedAgeSec !== null ||
    session.tracker.isSongCompleted()
  ) {
    return
  }

  const phaseInfo = getBossCallResponsePhase({
    section: activeRun.section,
    startBeat: activeRun.startBeat,
    rawBeat,
  })
  if (!phaseInfo) {
    return
  }

  const isCall = phaseInfo.phase === 'call'
  const barTag = phaseInfo.phaseBars > 1 ? ` · BAR ${phaseInfo.barInPhase}/${phaseInfo.phaseBars}` : ''
  const label = isCall
    ? `${boss.name.toUpperCase()}'S CALL · LISTEN${barTag}`
    : `YOUR TURN · ECHO THE BEAT!${barTag}`
  const accent = isCall ? '#c084fc' : '#34d399'
  const bg = isCall ? 'rgba(36, 20, 62, 0.88)' : 'rgba(10, 44, 34, 0.88)'

  ctx.save()
  ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif'
  const textW = ctx.measureText(label).width
  const boxW = textW + 32
  const boxH = 30
  const boxX = (width - boxW) * 0.5
  const boxY = y - boxH * 0.5

  ctx.fillStyle = bg
  ctx.strokeStyle = accent
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(boxX, boxY, boxW, boxH, 999)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.fillStyle = accent
  ctx.fillText(label, width * 0.5, boxY + 19.5)
  ctx.restore()
}
