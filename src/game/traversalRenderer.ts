import { DRUM_VOICE_BY_ID } from '../music-core'
import type { GameSession } from './gameSession'

export interface RenderTraversalParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly session: GameSession
  readonly rawBeat: number
}

const PIXELS_PER_BEAT = 165

// Render the B2 side-scrolling musical traversal world driven by authoritative beat position
export function renderTraversalWorld({
  ctx,
  width,
  height,
  session,
  rawBeat,
}: RenderTraversalParams): void {
  const fixture = session.getFixture()
  const stats = session.getStats()
  const energy = stats.energy
  const runnerX = width * 0.24
  const groundY = height * 0.62

  // Background transitions from dormant blueprint to luminous horizon based on energy
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  const midBlue = Math.round(24 + energy * 34)
  const midPurple = Math.round(18 + energy * 24)
  bg.addColorStop(0, '#070a14')
  bg.addColorStop(0.65, `rgb(${midPurple}, ${midPurple + 6}, ${midBlue})`)
  bg.addColorStop(1, '#090e1c')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const beatToX = (targetBeat: number): number =>
    runnerX + (targetBeat - rawBeat) * PIXELS_PER_BEAT

  const minVisibleBeat = rawBeat - runnerX / PIXELS_PER_BEAT - 2
  const maxVisibleBeat = rawBeat + (width - runnerX) / PIXELS_PER_BEAT + 2
  const startLoop = Math.max(0, Math.floor(Math.max(0, minVisibleBeat) / fixture.totalBeats))
  const endLoop = Math.max(0, Math.floor(Math.max(0, maxVisibleBeat) / fixture.totalBeats))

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

  // Draw harmony chord terrain blocks along the ground
  for (let loop = startLoop; loop <= endLoop; loop += 1) {
    for (const chord of fixture.chords) {
      const startBeat = loop * fixture.totalBeats + chord.beat
      const x1 = beatToX(startBeat)
      const x2 = beatToX(startBeat + chord.durationBeats)
      if (x2 < 0 || x1 > width) {
        continue
      }

      ctx.save()
      ctx.fillStyle = chord.color
      ctx.globalAlpha = 0.1 + energy * 0.14
      ctx.fillRect(x1 + 3, groundY, Math.max(0, x2 - x1 - 6), height - groundY)

      ctx.strokeStyle = chord.color
      ctx.globalAlpha = 0.45 + energy * 0.45
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(x1 + 3, groundY)
      ctx.lineTo(x2 - 3, groundY)
      ctx.stroke()

      ctx.fillStyle = chord.color
      ctx.globalAlpha = 0.65
      ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillText(chord.symbol, x1 + 14, groundY + 24)
      ctx.restore()
    }

    // Draw musical world features for each expected drum note
    for (const note of fixture.expectedDrums) {
      if (note.role === 'boss') {
        continue
      }
      const targetBeat = loop * fixture.totalBeats + note.beat
      const x = beatToX(targetBeat)
      if (x < -80 || x > width + 80) {
        continue
      }

      const key = `${loop}:${note.id}`
      const isHit = session.hitNoteKeys.has(key)
      const isMissed = session.missedNoteKeys.has(key)
      const isShattered = session.shatteredNoteKeys.has(key)
      const color = DRUM_VOICE_BY_ID[note.voice].color

      ctx.save()
      if (note.voice === 'kick') {
        // Kick: glowing propulsion pad + canyon dip ahead
        ctx.fillStyle = isHit ? '#34d399' : isMissed ? '#ef4444' : color
        ctx.globalAlpha = isHit ? 0.95 : 0.78
        ctx.beginPath()
        ctx.roundRect(x - 16, groundY - 8, 32, 10, 4)
        ctx.fill()

        // Upward chevron hint
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.globalAlpha = isHit ? 0.35 : 0.7
        ctx.beginPath()
        ctx.moveTo(x - 8, groundY - 16)
        ctx.lineTo(x, groundY - 24)
        ctx.lineTo(x + 8, groundY - 16)
        ctx.stroke()
      } else if (note.voice === 'snare') {
        // Snare: crystalline barrier that shatters when struck on time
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
          ctx.globalAlpha = isMissed ? 0.45 : 0.82
          ctx.beginPath()
          ctx.moveTo(x, groundY - 68)
          ctx.lineTo(x + 12, groundY - 34)
          ctx.lineTo(x, groundY)
          ctx.lineTo(x - 12, groundY - 34)
          ctx.closePath()
          ctx.fill()
        }
      } else if (note.voice === 'hihat-closed' || note.voice === 'hihat-open') {
        // Hi-hat: aerial energy orb feeding the momentum shield
        const orbY = groundY - 92
        ctx.fillStyle = isHit ? '#a9f5f8' : isMissed ? '#64748b' : color
        ctx.globalAlpha = isHit ? 0.25 : 0.85
        ctx.beginPath()
        ctx.arc(x, orbY, isHit ? 4 : 6.5, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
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
  // Hi-hat energy aura around runner
  if (session.runnerShieldGlow > 0.02) {
    ctx.strokeStyle = '#5ce1e6'
    ctx.globalAlpha = session.runnerShieldGlow * 0.75
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(runnerX, runnerY, 26 + session.runnerShieldGlow * 8, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Snare forward shock-slash
  if (session.snareSlashAgeSec !== null) {
    const slashT = Math.min(1, session.snareSlashAgeSec / 0.28)
    ctx.strokeStyle = '#ffd166'
    ctx.globalAlpha = (1 - slashT) * 0.95
    ctx.lineWidth = 4 * (1 - slashT * 0.5)
    ctx.beginPath()
    ctx.arc(runnerX + 18 + slashT * 36, runnerY, 24 + slashT * 14, -0.9, 0.9)
    ctx.stroke()
  }

  // Runner core diamond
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

  // Floating judgment callouts above the runner
  renderJudgmentCallouts({ ctx, x: runnerX, y: runnerY - 36, session })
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
