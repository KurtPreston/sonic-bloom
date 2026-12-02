import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { GameSession } from '../gameSession'

// Draw the musical runner with kick jump arc, snare slash, and hi-hat shield aura
export function renderRunner({
  ctx,
  session,
  runnerX,
  groundY,
}: {
  ctx: CanvasRenderingContext2D
  session: GameSession
  runnerX: number
  groundY: number
}): number {
  const stats = session.getStats()
  const jumpProgress = session.hero.actionProgress('jump')
  const slashProgress = session.hero.actionProgress('punch')
  const umbrella = session.hero.actionProgress('umbrella')
  const shieldGlow = umbrella === null ? 0 : 1 - umbrella
  const jumpHeight =
    jumpProgress !== null ? Math.sin(jumpProgress * Math.PI) * 76 : 0
  const runnerY = groundY - 22 - jumpHeight

  ctx.save()
  if (shieldGlow > 0.02) {
    ctx.strokeStyle = DRUM_VOICE_BY_ID['hihat-closed'].color
    ctx.globalAlpha = shieldGlow * 0.75
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(runnerX, runnerY, 26 + shieldGlow * 8, 0, Math.PI * 2)
    ctx.stroke()
  }

  if (slashProgress !== null) {
    const slashT = slashProgress
    ctx.strokeStyle = DRUM_VOICE_BY_ID.snare.color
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
  return runnerY
}
