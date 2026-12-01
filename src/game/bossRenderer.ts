import { DRUM_VOICE_BY_ID } from '../music-core'
import type { GameSession } from './gameSession'
import { renderJudgmentCallouts } from './traversalRenderer'

export interface RenderBossParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly session: GameSession
  readonly rawBeat: number
}

// Render the B3 call-and-response Boss Echo arena
export function renderBossArena({
  ctx,
  width,
  height,
  session,
  rawBeat,
}: RenderBossParams): void {
  const fixture = session.getFixture()
  const stats = session.getStats()
  const bloom = session.bossBloomProgress

  // Determine current round (0..3) and whether this measure is Boss LISTEN or Player ECHO
  const positiveBeat = Math.max(0, rawBeat)
  const beatInLoop = positiveBeat % fixture.totalBeats
  const measureInLoop = Math.floor(beatInLoop / 4)
  const isBossTurn = rawBeat < 0 ? true : measureInLoop % 2 === 0
  const roundNumber = Math.floor(measureInLoop / 2) + 1
  const currentChord =
    fixture.chords.find(
      (c) => beatInLoop >= c.beat && beatInLoop < c.beat + c.durationBeats,
    ) ?? fixture.chords[0]

  // Arena backdrop shifts from cool tension during Listen to warm gold-cyan during Echo
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    24,
    width * 0.5,
    height * 0.42,
    Math.max(width, height) * 0.7,
  )
  bg.addColorStop(
    0,
    isBossTurn ? 'rgba(88, 28, 135, 0.36)' : 'rgba(14, 116, 144, 0.34)',
  )
  bg.addColorStop(1, '#070a14')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const bossX = width * 0.5
  const bossY = height * 0.34
  const baseRadius = Math.min(width, height) * 0.11
  const pulseBoost = session.bossPulse * 18 + session.bossDamageFlash * 12

  // Draw the Echo Sentinel geometric core
  ctx.save()
  ctx.translate(bossX, bossY)

  // Outer rotating resonance polygon
  const sides = 6 + Math.min(6, Math.floor(bloom * 6))
  ctx.rotate(positiveBeat * 0.18)
  ctx.strokeStyle =
    session.bossDamageFlash > 0.2
      ? '#34d399'
      : isBossTurn
        ? '#c084fc'
        : currentChord.color
  ctx.lineWidth = 3 + session.bossPulse * 4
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

  // Inner bloom fill grows as player counters successfully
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
      // Counterattack beam shooting up into the Echo Sentinel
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

  // Phase banner: LISTEN vs ECHO! + 4-beat measure progress dots
  ctx.save()
  ctx.textAlign = 'center'
  ctx.font = '700 18px ui-sans-serif, system-ui, sans-serif'
  ctx.fillStyle =
    rawBeat < 0 ? '#fde047' : isBossTurn ? '#d8b4fe' : '#67e8f9'
  const banner =
    rawBeat < 0
      ? `COUNT IN · ${Math.ceil(Math.abs(rawBeat))}`
      : isBossTurn
        ? `ROUND ${roundNumber}/4 · LISTEN`
        : `ROUND ${roundNumber}/4 · ECHO!`
  ctx.fillText(banner, bossX, bossY - baseRadius - 32)

  // Show the current measure's 4 beats as a clear visual pulse bar
  const beatInBar = rawBeat < 0 ? -1 : beatInLoop % 4
  for (let b = 0; b < 4; b += 1) {
    const dx = bossX + (b - 1.5) * 26
    const dy = bossY + baseRadius + 30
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
  const barY = bossY + baseRadius + 48
  ctx.fillStyle = 'rgba(15, 23, 42, 0.7)'
  ctx.fillRect(barX, barY, barW, 6)
  ctx.fillStyle = stats.failed ? '#f87171' : '#34d399'
  ctx.fillRect(barX, barY, barW * bloom, 6)
  ctx.restore()

  renderJudgmentCallouts({
    ctx,
    x: bossX,
    y: bossY + baseRadius + 82,
    session,
  })
}
