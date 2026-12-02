import { DRUM_VOICE_BY_ID } from '../../music-core'
import { HERO_CONTACT } from './encounters'
import type { HeroState } from './heroState'

const OUTLINE = '#6b5b95'

interface PropAnchor {
  readonly ctx: CanvasRenderingContext2D
  readonly hero: HeroState
  readonly x: number
  readonly y: number
  readonly groundY: number
}

// Snare-colored boxing glove that shoots out to the wall's contact point
function drawPunch({ ctx, hero, x, y }: PropAnchor): void {
  const p = hero.actionProgress('punch')
  if (p === null) {
    return
  }
  const reach = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5) * (1 - Math.max(0, p - 0.6) * 2.5)
  const fistX = x + 12 + (HERO_CONTACT.fistReach - 12) * reach
  const color = DRUM_VOICE_BY_ID.snare.color

  // Arm, glove, and a quick impact burst at full extension
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(x + 8, y + 4)
  ctx.lineTo(fistX - 5, y + 2)
  ctx.stroke()
  ctx.fillStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(fistX, y + 2, 7.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  if (reach > 0.85) {
    ctx.strokeStyle = color
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(fistX + 6 + Math.cos(a) * 9, y + 2 + Math.sin(a) * 9)
      ctx.lineTo(fistX + 6 + Math.cos(a) * 15, y + 2 + Math.sin(a) * 15)
      ctx.stroke()
    }
  }
}

// Hat-colored umbrella that pops open over the bunny's head
function drawUmbrella({ ctx, hero, x, y, groundY }: PropAnchor): void {
  const p = hero.actionProgress('umbrella')
  if (p === null) {
    return
  }
  const open = Math.min(1, p / 0.15) * Math.min(1, (1 - p) / 0.25)
  // Dome peak sits ~15px above canopyY, right where falling raindrops make contact
  const canopyY = Math.min(groundY - HERO_CONTACT.umbrellaHeight + 15, y - 44)
  const halfW = 6 + 22 * open
  const color = DRUM_VOICE_BY_ID['hihat-closed'].color

  // Handle from paw to canopy, then a scalloped dome
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x + 4, y - 4)
  ctx.lineTo(x + 2, canopyY)
  ctx.stroke()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x + 2 - halfW, canopyY)
  ctx.quadraticCurveTo(x + 2, canopyY - 14 - 16 * open, x + 2 + halfW, canopyY)
  const scallops = 4
  for (let i = scallops; i > 0; i -= 1) {
    const sx = x + 2 - halfW + ((i - 0.5) / scallops) * halfW * 2
    ctx.quadraticCurveTo(sx, canopyY - 6, x + 2 - halfW + ((i - 1) / scallops) * halfW * 2, canopyY)
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
}

// Crash-colored shield bubble that swells out to the missile contact radius
function drawShield({ ctx, hero, x, y }: PropAnchor): void {
  const p = hero.actionProgress('shield')
  if (p === null) {
    return
  }
  const grow = 1 - (1 - Math.min(1, p / 0.2)) ** 2
  const r = HERO_CONTACT.shieldRadius * (0.6 + 0.4 * grow)
  const color = DRUM_VOICE_BY_ID.crash.color
  ctx.save()
  ctx.globalAlpha = 1 - p * 0.8
  ctx.fillStyle = color
  ctx.globalAlpha *= 0.18
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1 - p * 0.8
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.restore()
}

// Mishap overlays: dripping water when soaked, circling stars when dizzy
function drawMishapEffects({ ctx, hero, x, y }: PropAnchor): void {
  const soaked = hero.reactionProgress('soaked')
  if (soaked !== null) {
    ctx.fillStyle = DRUM_VOICE_BY_ID['hihat-closed'].color
    for (let i = 0; i < 5; i += 1) {
      const phase = (soaked * 2.5 + i * 0.21) % 1
      ctx.globalAlpha = 1 - phase
      ctx.beginPath()
      ctx.ellipse(x - 14 + i * 7, y - 10 + phase * 34, 2, 3, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  const dizzy = hero.reactionProgress('bonk') ?? hero.reactionProgress('knockback')
  if (dizzy !== null) {
    ctx.fillStyle = '#fde68a'
    ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    for (let i = 0; i < 3; i += 1) {
      const a = dizzy * Math.PI * 4 + (i / 3) * Math.PI * 2
      ctx.fillText('★', x + Math.cos(a) * 16, y - 30 + Math.sin(a) * 5)
    }
  }
}

// Draw every drum prop and mishap effect around the bunny's body center
export function renderHeroProps(anchor: PropAnchor): void {
  anchor.ctx.save()
  drawUmbrella(anchor)
  drawShield(anchor)
  drawPunch(anchor)
  drawMishapEffects(anchor)
  anchor.ctx.restore()
}
