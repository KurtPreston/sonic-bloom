import { DRUM_VOICE_BY_ID } from '../../music-core'
import { HERO_CONTACT } from './encounters'
import type { HeroState } from './heroState'

// Neutral bunny palette so drum-colored props and threats always stand out
const FUR = '#fff4e6'
const FUR_SHADE = '#e9dcf5'
const OUTLINE = '#6b5b95'
const INNER_EAR = '#ffc8dd'
const CHEEK = 'rgba(255, 143, 171, 0.55)'

const BODY_RX = 19
const BODY_RY = 17

// Resolved per-frame pose shared by every body-part drawer
interface BunnyPose {
  readonly x: number
  readonly y: number
  readonly tilt: number
  readonly squash: number
  readonly earSwing: number
  readonly earDroop: number
  readonly runPhase: number
  readonly airborne: boolean
  readonly eyes: 'open' | 'closed' | 'dizzy'
  readonly mouth: 'smile' | 'open' | 'frown'
  readonly alpha: number
}

const RUN_STEPS_PER_SEC = 5

// Work out position, squash, and expression from the hero's actions and mishaps
function resolvePose({
  hero,
  x,
  groundY,
  scrollPxPerSec,
}: {
  hero: HeroState
  x: number
  groundY: number
  scrollPxPerSec: number
}): BunnyPose {
  const t = hero.clockSec
  const runPhase = t * RUN_STEPS_PER_SEC * Math.PI * 2
  const jump = hero.actionProgress('jump')
  const fall = hero.reactionProgress('fall')
  const bonk = hero.reactionProgress('bonk')
  const soaked = hero.reactionProgress('soaked')
  const knock = hero.reactionProgress('knockback')
  const acting = hero.actionProgress('punch') !== null || hero.actionProgress('shield') !== null

  // Base run bob, then jump arc with stretch in the air and squash on takeoff/landing
  let y = groundY - HERO_CONTACT.bodyHeight + Math.abs(Math.sin(runPhase)) * -3
  let squash = 1 + Math.sin(runPhase * 2) * 0.03
  let tilt = 0
  let dx = 0
  if (jump !== null) {
    y = groundY - HERO_CONTACT.bodyHeight - Math.sin(jump * Math.PI) * 58
    squash = jump < 0.12 || jump > 0.88 ? 0.85 : 1.12
    tilt = -0.25 + jump * 0.5
  }

  // Mishaps: tumble into the pit, bonk backwards, or get knocked back by a missile
  let alpha = 1
  if (fall !== null) {
    // The miss is judged after the chasm passes, so drift back into the pit with the world
    if (fall < 0.55) {
      const age = (hero.reaction?.ageSec ?? 0)
      dx -= 18 + age * scrollPxPerSec
      y += (fall / 0.55) ** 2 * 90
      tilt = fall * 4
    } else {
      alpha = Math.floor(fall * 20) % 2 === 0 ? 0.35 : 1
    }
  }
  if (bonk !== null) {
    dx -= Math.sin(bonk * Math.PI) * 14
    tilt = -Math.sin(bonk * Math.PI) * 0.35
  }
  if (knock !== null) {
    dx -= Math.sin(knock * Math.PI) * 26
    tilt = -Math.sin(knock * Math.PI) * 0.6
    alpha = Math.floor(knock * 16) % 2 === 0 ? 0.5 : 1
  }

  // Blink every few seconds; mishaps override the face
  const blinking = t % 3.2 < 0.12
  const missed = fall !== null || bonk !== null || soaked !== null || knock !== null
  return {
    x: x + dx,
    y,
    tilt,
    squash,
    earSwing: jump !== null ? -0.5 : Math.sin(runPhase) * 0.12,
    earDroop: soaked !== null ? 1 - soaked * 0.4 : 0,
    runPhase,
    airborne: jump !== null,
    eyes: bonk !== null || knock !== null ? 'dizzy' : blinking ? 'closed' : 'open',
    mouth: missed ? 'frown' : acting || jump !== null ? 'open' : 'smile',
    alpha,
  }
}

// Long ears that trail back in the air and droop when soaked
function drawEars(ctx: CanvasRenderingContext2D, pose: BunnyPose): void {
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * 7, -BODY_RY + 4)
    ctx.rotate(side * 0.18 + pose.earSwing + side * pose.earDroop * 1.1)
    ctx.fillStyle = FUR
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(0, -14, 5.5, 15, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = INNER_EAR
    ctx.beginPath()
    ctx.ellipse(0, -14, 2.6, 10, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

// Kick-colored sneakers that alternate while running and tuck while airborne
function drawFeet(ctx: CanvasRenderingContext2D, pose: BunnyPose): void {
  ctx.fillStyle = DRUM_VOICE_BY_ID.kick.color
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 1.5
  for (const side of [-1, 1]) {
    const stride = pose.airborne ? 0 : Math.sin(pose.runPhase + (side > 0 ? Math.PI : 0)) * 5
    const lift = pose.airborne ? -4 : Math.max(0, Math.sin(pose.runPhase + (side > 0 ? Math.PI : 0))) * -3
    ctx.beginPath()
    ctx.ellipse(side * 8 + stride, BODY_RY - 1 + lift, 7, 4, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

// Round body with a soft belly shade
function drawBody(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = FUR
  ctx.strokeStyle = OUTLINE
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.ellipse(0, 0, BODY_RX, BODY_RY, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = FUR_SHADE
  ctx.beginPath()
  ctx.ellipse(-2, 7, 11, 7, 0, 0, Math.PI * 2)
  ctx.fill()
}

// Eyes, cheeks, and mouth facing the direction of travel
function drawFace(ctx: CanvasRenderingContext2D, pose: BunnyPose): void {
  ctx.strokeStyle = '#1e1b2e'
  ctx.fillStyle = '#1e1b2e'
  ctx.lineWidth = 2
  for (const ex of [3, 11]) {
    ctx.beginPath()
    if (pose.eyes === 'open') {
      ctx.ellipse(ex, -4, 2.4, 3.4, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(ex + 0.8, -5.2, 0.9, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#1e1b2e'
    } else if (pose.eyes === 'closed') {
      ctx.moveTo(ex - 2.5, -4)
      ctx.lineTo(ex + 2.5, -4)
      ctx.stroke()
    } else {
      ctx.moveTo(ex - 2.5, -6.5)
      ctx.lineTo(ex + 2.5, -1.5)
      ctx.moveTo(ex + 2.5, -6.5)
      ctx.lineTo(ex - 2.5, -1.5)
      ctx.stroke()
    }
  }

  // Rosy cheeks and a mouth that smiles, gasps, or frowns
  ctx.fillStyle = CHEEK
  ctx.beginPath()
  ctx.ellipse(15, 2, 3, 2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  if (pose.mouth === 'open') {
    ctx.fillStyle = '#7a2e4a'
    ctx.ellipse(8, 3.5, 2.2, 2.6, 0, 0, Math.PI * 2)
    ctx.fill()
  } else {
    const curve = pose.mouth === 'smile' ? 2.5 : -2.5
    ctx.moveTo(5, 3)
    ctx.quadraticCurveTo(8, 3 + curve, 11, 3)
    ctx.stroke()
  }
}

// Draw the bunny; returns its body center so props and overlays can attach to it
export function renderBunnyHero({
  ctx,
  hero,
  x,
  groundY,
  scrollPxPerSec,
}: {
  ctx: CanvasRenderingContext2D
  hero: HeroState
  x: number
  groundY: number
  scrollPxPerSec: number
}): { x: number; y: number } {
  const pose = resolvePose({ hero, x, groundY, scrollPxPerSec })
  ctx.save()
  ctx.globalAlpha = pose.alpha
  ctx.translate(pose.x, pose.y)

  // Drop shadow stays on the ground while the body moves
  ctx.save()
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'
  ctx.beginPath()
  ctx.ellipse(0, groundY - pose.y + 2, 16 - (groundY - pose.y - HERO_CONTACT.bodyHeight) * 0.12, 4, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Body parts share the tilt and squash
  ctx.rotate(pose.tilt)
  ctx.scale(1 / pose.squash, pose.squash)
  drawEars(ctx, pose)
  drawBody(ctx)
  drawFeet(ctx, pose)
  drawFace(ctx, pose)
  ctx.restore()

  return { x: pose.x, y: pose.y }
}
