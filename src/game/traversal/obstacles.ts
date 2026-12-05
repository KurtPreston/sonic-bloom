import { DRUM_VOICE_BY_ID } from '../../music-core'
import {
  CHASM_WIDTH_BEATS,
  HERO_CONTACT,
  encounterPose,
  type EncounterFrame,
  type EncounterKind,
} from './encounters'

export type EncounterState = 'pending' | 'hit' | 'missed'

export interface EncounterDraw {
  readonly ctx: CanvasRenderingContext2D
  readonly kind: EncounterKind
  readonly beatsUntil: number
  readonly frame: EncounterFrame
  readonly state: EncounterState
  // Picks the look within a kind, e.g. cracked wall vs blob enemy for snares
  readonly variant: number
  readonly alpha: number
}

const MISS_TINT = '#ef4444'
const INK = '#1e1b2e'

// Chasm: a dark pit cut into the ground with kick-colored glowing edges
function drawChasm({ ctx, beatsUntil, frame, state }: EncounterDraw): void {
  const pose = encounterPose({ kind: 'chasm', beatsUntil, frame })
  const w = (frame.chasmWidthBeats ?? CHASM_WIDTH_BEATS) * frame.pixelsPerBeat
  const edge = state === 'missed' ? MISS_TINT : DRUM_VOICE_BY_ID.kick.color
  const pit = ctx.createLinearGradient(0, frame.groundY, 0, frame.groundY + 120)
  pit.addColorStop(0, '#05060c')
  pit.addColorStop(1, 'rgba(5, 6, 12, 0.6)')
  ctx.fillStyle = pit
  ctx.fillRect(pose.x, frame.groundY - 2, w, 140)

  // Glowing lips on both sides of the gap (layered alpha halo avoids costly shadowBlur)
  ctx.fillStyle = edge
  ctx.save()
  ctx.globalAlpha = state === 'hit' ? 0.34 : 0.22
  const halo = state === 'hit' ? 6 : 4
  ctx.fillRect(pose.x - 4 - halo, frame.groundY - 3 - halo, 5 + halo * 2, 14 + halo * 2)
  ctx.fillRect(pose.x + w - 1 - halo, frame.groundY - 3 - halo, 5 + halo * 2, 14 + halo * 2)
  ctx.restore()
  ctx.fillRect(pose.x - 4, frame.groundY - 3, 5, 14)
  ctx.fillRect(pose.x + w - 1, frame.groundY - 3, 5, 14)
}

// Wall or blob enemy in the snare color; shatters into flying chunks when punched
function drawWall({ ctx, beatsUntil, frame, state, variant }: EncounterDraw): void {
  const pose = encounterPose({ kind: 'wall', beatsUntil, frame })
  const color = DRUM_VOICE_BY_ID.snare.color
  // Punched walls burst in their own color; missed ones crumble red over the bonked hero
  if (state !== 'pending' && beatsUntil < 0) {
    const debrisColor = state === 'hit' ? color : MISS_TINT
    drawDebris({ ctx, x: pose.x + 10, y: frame.groundY - 28, since: -beatsUntil, color: debrisColor })
    return
  }
  ctx.fillStyle = color
  ctx.strokeStyle = state === 'missed' ? MISS_TINT : INK
  ctx.lineWidth = 2
  if (variant % 2 === 0) {
    // Cracked brick wall
    ctx.beginPath()
    ctx.roundRect(pose.x, frame.groundY - 58, 22, 58, 3)
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(pose.x + 4, frame.groundY - 50)
    ctx.lineTo(pose.x + 12, frame.groundY - 36)
    ctx.lineTo(pose.x + 7, frame.groundY - 24)
    ctx.lineTo(pose.x + 16, frame.groundY - 10)
    ctx.moveTo(pose.x, frame.groundY - 29)
    ctx.lineTo(pose.x + 22, frame.groundY - 29)
    ctx.stroke()
    return
  }
  drawBlobEnemy({ ctx, x: pose.x, groundY: frame.groundY, beatsUntil })
}

// Grumpy bouncing blob enemy facing the hero
function drawBlobEnemy({
  ctx,
  x,
  groundY,
  beatsUntil,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  groundY: number
  beatsUntil: number
}): void {
  const bounce = Math.abs(Math.sin(beatsUntil * Math.PI * 2)) * 5
  const cy = groundY - 20 - bounce
  ctx.beginPath()
  ctx.ellipse(x + 14, cy, 16, 19, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Angry eyes and brows looking left at the bunny
  ctx.fillStyle = INK
  for (const ex of [6, 15]) {
    ctx.beginPath()
    ctx.arc(x + ex, cy - 4, 2.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x + ex - 4, cy - 11 + (ex === 6 ? 0 : 2))
    ctx.lineTo(x + ex + 3, cy - 9 + (ex === 6 ? 2 : 0))
    ctx.stroke()
  }
}

// Chunks that burst away from a smashed wall
function drawDebris({
  ctx,
  x,
  y,
  since,
  color,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  y: number
  since: number
  color: string
}): void {
  if (since > 1) {
    return
  }
  ctx.fillStyle = color
  ctx.globalAlpha *= 1 - since
  for (let i = 0; i < 7; i += 1) {
    const a = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.9
    const d = since * 120
    ctx.save()
    ctx.translate(x + Math.cos(a) * d + since * 60, y + Math.sin(a) * d + since * since * 160)
    ctx.rotate(since * 8 + i)
    ctx.fillRect(-4, -3, 8, 6)
    ctx.restore()
  }
}

// Raindrop: launches out of Claus's hi-hat as a cloud, hangs overhead, then falls onto the umbrella
function drawRaindrop({ ctx, beatsUntil, frame, state }: EncounterDraw): void {
  const pose = encounterPose({ kind: 'raindrop', beatsUntil, frame })
  const color = DRUM_VOICE_BY_ID['hihat-closed'].color
  const targetCloudY = frame.ceilingY - 10

  // During the first 0.75 beats after launch (at the boss call beat), arc the cloud out of Claus's hi-hat
  const launchWindow = 0.75
  const launchBeat = frame.cloudLaunchBeat ?? 4
  const origin = frame.cloudOrigin
  const isLaunching = Boolean(origin) && beatsUntil > launchBeat - launchWindow && beatsUntil <= launchBeat + 0.08
  const launchT = isLaunching ? Math.max(0, Math.min(1, (launchBeat + 0.05 - beatsUntil) / launchWindow)) : 1
  const launchEase = 1 - Math.pow(1 - launchT, 3)

  const cloudX = isLaunching && origin
    ? origin.x + (pose.x - origin.x) * launchEase
    : pose.x
  const cloudY = isLaunching && origin
    ? origin.y + (targetCloudY - origin.y) * launchEase - Math.sin(launchT * Math.PI) * 22
    : targetCloudY
  const cloudScale = isLaunching ? 0.4 + 0.6 * launchEase : 1

  // Wind-streak trail streaming directly from Claus's hi-hat behind the rising cloud
  if (isLaunching && origin) {
    const dx = origin.x - cloudX
    const dy = origin.y - cloudY
    const dist = Math.hypot(dx, dy) || 1
    const ux = dx / dist
    const uy = dy / dist
    const px = -uy
    const py = ux
    const trailLen = Math.min(dist, 28 + (1 - launchT) * 56)

    ctx.save()
    ctx.strokeStyle = color
    ctx.lineCap = 'round'
    for (let i = 0; i < 3; i += 1) {
      ctx.globalAlpha = (1 - launchT) * (0.68 - i * 0.16)
      ctx.lineWidth = 3 - i * 0.7
      const spread = (i - 1) * 6
      const sx = cloudX + px * spread
      const sy = cloudY + py * spread
      ctx.beginPath()
      ctx.moveTo(sx + ux * 10, sy + uy * 10)
      ctx.lineTo(sx + ux * (10 + trailLen), sy + uy * (10 + trailLen))
      ctx.stroke()
    }
    ctx.restore()
  }

  // Little cloud that releases the drop, puffing up from the hi-hat and fading once it has fallen
  const cloudFade = Math.max(0, Math.min(1, beatsUntil + 0.4))
  if (cloudFade > 0) {
    ctx.save()
    ctx.globalAlpha *= (isLaunching ? 0.85 : 0.55) * cloudFade
    ctx.fillStyle = color
    for (const [dx, r] of [[-9, 8], [0, 11], [10, 8]] as const) {
      ctx.beginPath()
      ctx.arc(cloudX + dx * cloudScale, cloudY, r * cloudScale, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // Hide the hanging teardrop until the cloud finishes shooting into its sky slot
  if (isLaunching && launchT < 0.75) {
    return
  }

  // Splash outward from the umbrella on a hit; otherwise a falling teardrop
  if (state === 'hit' && beatsUntil < 0) {
    const since = -beatsUntil
    if (since < 0.6) {
      const cy = frame.groundY - HERO_CONTACT.umbrellaHeight
      ctx.fillStyle = color
      ctx.globalAlpha *= 1 - since / 0.6
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i += 1) {
          ctx.beginPath()
          ctx.arc(frame.heroX + side * (16 + since * 70 + i * 8), cy - 6 + since * since * 120 - i * 6, 2.4, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    return
  }
  if (state === 'missed' && pose.y > frame.groundY) {
    return
  }
  ctx.fillStyle = state === 'missed' ? MISS_TINT : color
  ctx.beginPath()
  ctx.moveTo(pose.x, pose.y - 11)
  ctx.quadraticCurveTo(pose.x + 6, pose.y - 1, pose.x, pose.y + 4)
  ctx.quadraticCurveTo(pose.x - 6, pose.y - 1, pose.x, pose.y - 11)
  ctx.fill()
}

// Homing missile in the crash color with a flame trail; bursts against the shield on a hit
function drawMissile({ ctx, beatsUntil, frame, state }: EncounterDraw): void {
  const color = DRUM_VOICE_BY_ID.crash.color
  const pose = encounterPose({ kind: 'missile', beatsUntil, frame })
  if (state === 'hit' && beatsUntil < 0) {
    drawBurst({ ctx, x: pose.x, y: pose.y, since: -beatsUntil, color })
    return
  }
  if (!pose.visible || (state === 'missed' && beatsUntil < -0.35)) {
    return
  }

  // Exhaust trail sampled from where the missile just was along its curve
  for (let i = 1; i <= 6; i += 1) {
    const back = encounterPose({ kind: 'missile', beatsUntil: beatsUntil + i * 0.05, frame })
    ctx.fillStyle = i < 3 ? '#fff7cc' : color
    ctx.globalAlpha = 0.5 * (1 - i / 7)
    ctx.beginPath()
    ctx.arc(back.x, back.y, 5 - i * 0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Body with nose cone and fins, rotated along its heading
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.rotate(pose.angle)
  ctx.fillStyle = state === 'missed' ? MISS_TINT : color
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(14, 0)
  ctx.lineTo(4, -6)
  ctx.lineTo(-12, -6)
  ctx.lineTo(-17, -10)
  ctx.lineTo(-15, 0)
  ctx.lineTo(-17, 10)
  ctx.lineTo(-12, 6)
  ctx.lineTo(4, 6)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

// Expanding ring and sparks where a missile hits the shield
function drawBurst({
  ctx,
  x,
  y,
  since,
  color,
}: {
  ctx: CanvasRenderingContext2D
  x: number
  y: number
  since: number
  color: string
}): void {
  if (since > 0.7) {
    return
  }
  const t = since / 0.7
  ctx.strokeStyle = color
  ctx.globalAlpha *= 1 - t
  ctx.lineWidth = 4 * (1 - t) + 1
  ctx.beginPath()
  ctx.arc(x, y, 8 + t * 40, 0, Math.PI * 2)
  ctx.stroke()
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(x + Math.cos(a) * (10 + t * 30), y + Math.sin(a) * (10 + t * 30))
    ctx.lineTo(x + Math.cos(a) * (16 + t * 50), y + Math.sin(a) * (16 + t * 50))
    ctx.stroke()
  }
}

const DRAWERS: Record<EncounterKind, (d: EncounterDraw) => void> = {
  chasm: drawChasm,
  wall: drawWall,
  raindrop: drawRaindrop,
  missile: drawMissile,
}

// Draw one drum-matched threat at its on-beat pose
export function renderEncounter(draw: EncounterDraw): void {
  draw.ctx.save()
  draw.ctx.globalAlpha = draw.alpha
  DRAWERS[draw.kind](draw)
  draw.ctx.restore()
}
