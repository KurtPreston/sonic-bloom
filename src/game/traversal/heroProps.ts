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

// Draw the umbrella shaft and curved J-handle from the bunny's paw up to canopy height
function drawUmbrellaStick({
  ctx,
  pawX,
  pawY,
  topX,
  topY,
  strokeStyle,
  lineWidth = 2.4,
}: {
  ctx: CanvasRenderingContext2D
  pawX: number
  pawY: number
  topX: number
  topY: number
  strokeStyle: string
  lineWidth?: number
}): void {
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(pawX, pawY)
  ctx.lineTo(topX, topY)
  ctx.stroke()

  // Small J-hook handle below the paw
  ctx.beginPath()
  ctx.arc(pawX - 3, pawY + 1, 3.2, 0, Math.PI, false)
  ctx.stroke()
}

// Draw the scalloped umbrella canopy dome (shared by full closed-hat and canopy-only open-hat)
function drawUmbrellaCanopy({
  ctx,
  centerX,
  canopyY,
  halfW,
  open,
  color,
  openHatStyle,
}: {
  ctx: CanvasRenderingContext2D
  centerX: number
  canopyY: number
  halfW: number
  open: number
  color: string
  openHatStyle: boolean
}): void {
  ctx.save()
  ctx.fillStyle = color
  ctx.strokeStyle = openHatStyle ? '#e0f2fe' : OUTLINE
  ctx.lineWidth = openHatStyle ? 2.2 : 2
  if (openHatStyle) {
    ctx.globalAlpha *= 0.85
  }
  ctx.beginPath()
  ctx.moveTo(centerX - halfW, canopyY)
  ctx.quadraticCurveTo(centerX, canopyY - 14 - 16 * open, centerX + halfW, canopyY)
  const scallops = 4
  for (let i = scallops; i > 0; i -= 1) {
    const sx = centerX - halfW + ((i - 0.5) / scallops) * halfW * 2
    ctx.quadraticCurveTo(
      sx,
      canopyY - 6,
      centerX - halfW + ((i - 1) / scallops) * halfW * 2,
      canopyY,
    )
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

// Hat-colored umbrella: pedal held = stick ready, closed hat = full umbrella, open hat = canopy only
function drawUmbrella({ ctx, hero, x, y, groundY }: PropAnchor): void {
  const closedP = hero.actionProgress('umbrella')
  const openP = hero.actionProgress('umbrella-open')
  const alertP = hero.missingStickAlertProgress()

  // Dome peak sits ~15px above canopyY, right where falling raindrops make contact
  const canopyY = Math.min(groundY - HERO_CONTACT.umbrellaHeight + 15, y - 44)
  const pawX = x + 4
  const pawY = y - 4
  const topX = x + 2

  // 1. Pedal-held indicator: draw the stick held up ready when pedal is down (and no full umbrella yet)
  if (hero.hiHatPedalDown && closedP === null) {
    ctx.save()
    drawUmbrellaStick({
      ctx,
      pawX,
      pawY,
      topX,
      topY: canopyY + 4,
      strokeStyle: DRUM_VOICE_BY_ID['hihat-closed'].color,
      lineWidth: 2.6,
    })
    // Small closed-umbrella ferrule tip at the top of the stick
    ctx.fillStyle = DRUM_VOICE_BY_ID['hihat-closed'].color
    ctx.beginPath()
    ctx.arc(topX, canopyY + 2, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 2. Closed hat: full umbrella (stick + scalloped canopy)
  if (closedP !== null) {
    const open = Math.min(1, closedP / 0.15) * Math.min(1, (1 - closedP) / 0.25)
    const halfW = 6 + 22 * open
    drawUmbrellaStick({ ctx, pawX, pawY, topX, topY: canopyY, strokeStyle: OUTLINE, lineWidth: 2.2 })
    drawUmbrellaCanopy({
      ctx,
      centerX: topX,
      canopyY,
      halfW,
      open,
      color: DRUM_VOICE_BY_ID['hihat-closed'].color,
      openHatStyle: false,
    })
  } else if (openP !== null) {
    // 3. Open hat: only the top canopy pops overhead without the stick
    const open = Math.min(1, openP / 0.15) * Math.min(1, (1 - openP) / 0.25)
    const halfW = 6 + 22 * open
    drawUmbrellaCanopy({
      ctx,
      centerX: topX,
      canopyY: canopyY - 4,
      halfW,
      open,
      color: DRUM_VOICE_BY_ID['hihat-open'].color,
      openHatStyle: true,
    })
  }

  // 4. Missing-stick warning: flash the empty stick space red when open hat is played for a raindrop
  if (alertP !== null && closedP === null) {
    const fade = 1 - alertP
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(alertP * Math.PI * 5))
    ctx.save()

    // Soft red highlight capsule showing the empty space where the stick belongs
    ctx.strokeStyle = '#ef4444'
    ctx.globalAlpha = fade * pulse * 0.42
    ctx.lineWidth = 10
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(pawX, pawY)
    ctx.lineTo(topX, canopyY + 2)
    ctx.stroke()

    // Crisp pulsing red dashed outline of the missing stick
    ctx.strokeStyle = '#f87171'
    ctx.globalAlpha = fade * pulse * 0.95
    ctx.lineWidth = 2.6
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(pawX, pawY)
    ctx.lineTo(topX, canopyY + 2)
    ctx.stroke()
    ctx.setLineDash([])

    // Pulsing red J-handle outline at the paw
    ctx.beginPath()
    ctx.arc(pawX - 3, pawY + 1, 3.6, 0, Math.PI, false)
    ctx.stroke()
    ctx.restore()
  }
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
