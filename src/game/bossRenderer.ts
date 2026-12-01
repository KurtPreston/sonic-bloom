import { DRUM_VOICE_BY_ID } from '../music-core'
import type { GameSession } from './gameSession'
import {
  renderJudgmentCallouts,
  renderPhraseOutcomeBanner,
} from './traversalRenderer'

export interface RenderBossParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly session: GameSession
  readonly rawBeat: number
}

// Render the escalating call-and-response Boss Echo arena (1 -> 2 -> 4 bar phrases)
export function renderBossArena({
  ctx,
  width,
  height,
  session,
  rawBeat,
}: RenderBossParams): void {
  const activeRun = session.getActiveRun()
  const section = activeRun.section
  const song = session.getSong()
  const stats = session.getStats()
  const bloom = session.bossBloomProgress

  const positiveBeat = Math.max(0, rawBeat)
  const beatInSection = Math.max(0, positiveBeat - activeRun.startBeat)
  const phraseBeats = section.phraseMeasures * 4
  const isBossTurn = rawBeat < 0 ? true : beatInSection < phraseBeats
  const turnBeat = isBossTurn ? beatInSection : beatInSection - phraseBeats
  const barInTurn = Math.min(section.phraseMeasures, Math.floor(turnBeat / 4) + 1)

  const currentChord =
    section.chords.find(
      (c) => beatInSection >= c.beat && beatInSection < c.beat + c.durationBeats,
    ) ?? section.chords[0]

  // Arena backdrop shifts from cool purple during Listen to luminous cyan/emerald during Echo
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    24,
    width * 0.5,
    height * 0.44,
    Math.max(width, height) * 0.72,
  )
  const intensityBoost = section.intensity * 0.05
  bg.addColorStop(
    0,
    isBossTurn
      ? `rgba(88, 28, 135, ${(0.34 + intensityBoost).toFixed(2)})`
      : `rgba(14, 116, 144, ${(0.34 + intensityBoost).toFixed(2)})`,
  )
  bg.addColorStop(1, '#070a14')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const bossX = width * 0.5
  const bossY = height * 0.37
  const baseRadius = Math.min(width, height) * 0.1
  const pulseBoost = session.bossPulse * 18 + session.bossDamageFlash * 12

  // Draw the Echo Sentinel geometric core
  ctx.save()
  ctx.translate(bossX, bossY)

  const sides = 6 + Math.min(6, Math.floor(bloom * 6))
  ctx.rotate(positiveBeat * 0.18)
  ctx.strokeStyle =
    session.bossDamageFlash > 0.2
      ? '#34d399'
      : isBossTurn
        ? '#c084fc'
        : currentChord.color
  ctx.lineWidth = 3 + session.bossPulse * 4 + section.intensity * 0.6
  ctx.beginPath()
  for (let i = 0; i <= sides; i += 1) {
    const angle = (Math.PI * 2 * i) / sides
    const r = baseRadius + pulseBoost
    const px = Math.cos(angle) * r
    const py = Math.sin(angle) * r
    if (i === 0) {
      ctx.moveTo(px, py)
    } else {
      ctx.lineTo(px, py)
    }
  }
  ctx.closePath()
  ctx.stroke()

  ctx.fillStyle = session.bossDamageFlash > 0.2 ? '#34d399' : currentChord.color
  ctx.globalAlpha = 0.22 + bloom * 0.55
  ctx.beginPath()
  ctx.arc(0, 0, baseRadius * (0.35 + bloom * 0.52), 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Draw active telegraph rings (Boss Listen) and counterattack beams (Player Echo)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const pulse of session.pulses) {
    const t = Math.min(1, pulse.ageSec / pulse.durationSec)
    const voiceColor = DRUM_VOICE_BY_ID[pulse.voice].color

    if (pulse.grade === 'boss-call') {
      ctx.strokeStyle = voiceColor
      ctx.globalAlpha = (1 - t) * 0.9
      ctx.lineWidth = 4 * (1 - t * 0.5)
      ctx.beginPath()
      ctx.arc(bossX, bossY, baseRadius + t * 140, 0, Math.PI * 2)
      ctx.stroke()
    } else if (pulse.grade === 'perfect' || pulse.grade === 'good') {
      ctx.strokeStyle = voiceColor
      ctx.globalAlpha = (1 - t) * 0.95
      ctx.lineWidth = 5 * (1 - t * 0.5)
      ctx.beginPath()
      ctx.moveTo(bossX, height * 0.68)
      ctx.lineTo(bossX, bossY + baseRadius * 0.4)
      ctx.stroke()
    }
  }
  ctx.restore()

  // Phase banner: explicit phase, bar length, attempt status, and LISTEN vs ECHO!
  ctx.save()
  ctx.textAlign = 'center'
  ctx.font = '700 17px ui-sans-serif, system-ui, sans-serif'
  ctx.fillStyle =
    rawBeat < 0 ? '#fde047' : isBossTurn ? '#d8b4fe' : '#67e8f9'
  const barLabel =
    section.phraseMeasures > 1
      ? `BAR ${barInTurn}/${section.phraseMeasures}`
      : '1 BAR'
  const attemptTag =
    activeRun.attemptNumber > 1 ? ` · RETRY #${activeRun.attemptNumber}` : ''
  const banner =
    rawBeat < 0
      ? `COUNT IN · ${Math.ceil(Math.abs(rawBeat))}`
      : isBossTurn
        ? `PHASE ${section.index + 1}/${song.sections.length} · ${section.title.toUpperCase()} · LISTEN (${barLabel})${attemptTag}`
        : `PHASE ${section.index + 1}/${song.sections.length} · ${section.title.toUpperCase()} · ECHO! (${barLabel})${attemptTag}`
  ctx.fillText(banner, bossX, bossY - baseRadius - 26)

  // Current measure 4-beat pulse dots
  const beatInBar = rawBeat < 0 ? -1 : turnBeat % 4
  for (let b = 0; b < 4; b += 1) {
    const dx = bossX + (b - 1.5) * 26
    const dy = bossY + baseRadius + 28
    const active = beatInBar >= b && beatInBar < b + 1
    ctx.fillStyle = active
      ? isBossTurn
        ? '#c084fc'
        : '#34d399'
      : 'rgba(148, 178, 224, 0.25)'
    ctx.beginPath()
    ctx.arc(dx, dy, active ? 6.5 : 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Boss bloom meter bar
  const barW = 200
  const barX = bossX - barW / 2
  const barY = bossY + baseRadius + 46
  ctx.fillStyle = 'rgba(15, 23, 42, 0.7)'
  ctx.fillRect(barX, barY, barW, 6)
  ctx.fillStyle = stats.failed ? '#f87171' : '#34d399'
  ctx.fillRect(barX, barY, barW * bloom, 6)
  ctx.restore()

  renderJudgmentCallouts({
    ctx,
    x: bossX,
    y: bossY + baseRadius + 78,
    session,
  })
  renderPhraseOutcomeBanner({ ctx, width, y: height * 0.24, session })
}
