import { DRUM_VOICES } from '../music-core'
import {
  VOICE_ORIGINS,
  type VisualEffect,
  type VisualStageState,
} from './stageState'

export interface RenderStageParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly state: VisualStageState
}

// Render the dormant blueprint world and awakened musical effects onto Canvas 2D
export function renderStage({
  ctx,
  width,
  height,
  state,
}: RenderStageParams): void {
  const bloom = state.bloomEnergy
  const minDim = Math.min(width, height)

  // Background gradient transitions from dormant cool blueprint navy to warm awakened glow
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.58,
    minDim * 0.05,
    width * 0.5,
    height * 0.58,
    Math.max(width, height) * 0.75,
  )
  const centerLight = Math.round(14 + bloom * 22)
  const centerBlue = Math.round(28 + bloom * 38)
  bg.addColorStop(0, `rgb(${centerLight + 8}, ${centerLight + 6}, ${centerBlue})`)
  bg.addColorStop(1, '#080b14')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  drawBlueprintGrid({ ctx, width, height, bloom, pulse: state.groundPulse })
  drawDormantAnchors({ ctx, width, height, bloom })

  // Draw active piano harmonic structures and drum effects with additive luminosity
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  drawPianoLayer({ ctx, width, height, state })
  for (const effect of state.effects) {
    drawEffect({ ctx, width, height, effect })
  }

  for (const particle of state.particles) {
    const progress = particle.ageSec / particle.durationSec
    const alpha = Math.max(0, 1 - progress)
    ctx.globalAlpha = alpha * 0.85
    ctx.fillStyle = particle.color
    ctx.beginPath()
    ctx.arc(
      particle.x * width,
      particle.y * height,
      particle.size * (1 - progress * 0.5),
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }
  ctx.restore()
}

function drawBlueprintGrid({
  ctx,
  width,
  height,
  bloom,
  pulse,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  bloom: number
  pulse: number
}): void {
  const spacing = 48
  const alpha = 0.055 + bloom * 0.09 + pulse * 0.06
  ctx.save()
  ctx.strokeStyle = `rgba(120, 180, 255, ${alpha.toFixed(3)})`
  ctx.lineWidth = 1

  ctx.beginPath()
  for (let x = spacing / 2; x < width; x += spacing) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
  }
  for (let y = spacing / 2; y < height; y += spacing) {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.stroke()

  // Ground horizon reacts to kick propulsion
  const horizonY = height * 0.78 + pulse * 6
  ctx.strokeStyle = `rgba(255, 130, 90, ${(0.12 + pulse * 0.55).toFixed(3)})`
  ctx.lineWidth = 1.5 + pulse * 2.5
  ctx.beginPath()
  ctx.moveTo(0, horizonY)
  ctx.lineTo(width, horizonY)
  ctx.stroke()
  ctx.restore()
}

function drawDormantAnchors({
  ctx,
  width,
  height,
  bloom,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  bloom: number
}): void {
  ctx.save()
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (const info of DRUM_VOICES) {
    const origin = VOICE_ORIGINS[info.voice]
    const cx = origin.x * width
    const cy = origin.y * height
    const radius = info.voice === 'kick' ? 28 : 20

    ctx.strokeStyle = info.color
    ctx.globalAlpha = 0.16 + bloom * 0.18
    ctx.lineWidth = 1.25
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.stroke()

    ctx.setLineDash([])
    ctx.fillStyle = info.color
    ctx.globalAlpha = 0.28 + bloom * 0.22
    ctx.fillText(info.shortLabel, cx, cy)
  }
  ctx.restore()
}

function drawPianoLayer({
  ctx,
  width,
  height,
  state,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  state: VisualStageState
}): void {
  if (state.pianoNotes.length === 0) {
    return
  }

  // Connect simultaneous active piano notes with a luminous harmonic chord thread
  const activeNotes = state.pianoNotes
    .filter((note) => note.releasedAgeSec === null)
    .sort((a, b) => a.midiNote - b.midiNote)

  if (activeNotes.length >= 2) {
    ctx.save()
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.36)'
    ctx.lineWidth = 2
    ctx.beginPath()
    activeNotes.forEach((note, index) => {
      const x = note.x * width
      const y = note.y * height
      if (index === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    })
    ctx.stroke()
    ctx.restore()
  }

  // Render each sustained piano note as a pitch-positioned vertical ribbon and glowing node
  for (const note of state.pianoNotes) {
    const releaseProgress =
      note.releasedAgeSec === null ? 0 : Math.min(1, note.releasedAgeSec / 0.65)
    const alpha = Math.max(0, (1 - releaseProgress) * (0.45 + note.velocity * 0.55))
    const cx = note.x * width
    const cy = note.y * height
    const horizonY = height * 0.78
    const breathe = 1 + Math.sin(note.ageSec * 5) * 0.08
    const radius = (10 + note.velocity * 18) * breathe * (1 - releaseProgress * 0.3)

    // Vertical luminous pillar anchoring the pitch to the horizon
    const pillar = ctx.createLinearGradient(cx, cy, cx, horizonY)
    pillar.addColorStop(0, note.color)
    pillar.addColorStop(1, 'rgba(0, 0, 0, 0)')

    ctx.save()
    ctx.globalAlpha = alpha * 0.42
    ctx.fillStyle = pillar
    const barWidth = 4 + note.velocity * 10
    ctx.fillRect(cx - barWidth / 2, cy, barWidth, Math.max(0, horizonY - cy))

    // Glowing note core + crisp attack ring
    ctx.globalAlpha = alpha * 0.9
    ctx.fillStyle = note.color
    ctx.beginPath()
    ctx.arc(cx, cy, radius * 0.45, 0, Math.PI * 2)
    ctx.fill()

    const attackT = Math.min(1, note.ageSec / 0.35)
    ctx.globalAlpha = alpha * (0.65 - attackT * 0.3)
    ctx.strokeStyle = note.color
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, radius * (0.85 + attackT * 0.7), 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

function drawEffect({
  ctx,
  width,
  height,
  effect,
}: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  effect: VisualEffect
}): void {
  const t = Math.min(1, effect.ageSec / effect.durationSec)
  const easeOut = 1 - (1 - t) * (1 - t)
  const alpha = Math.max(0, 1 - t)
  const cx = effect.x * width
  const cy = effect.y * height
  const scale = Math.min(width, height) * (0.22 + effect.velocity * 0.34)

  ctx.save()
  ctx.strokeStyle = effect.color
  ctx.fillStyle = effect.color

  switch (effect.kind) {
    case 'shockwave': {
      // Kick: heavy expanding radial wave + warm inner flash
      const radius = 24 + easeOut * scale * 1.15
      ctx.globalAlpha = alpha * 0.9
      ctx.lineWidth = (4 + effect.velocity * 10) * (1 - t * 0.65)
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()

      ctx.globalAlpha = alpha * 0.32
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 0.42, 0, Math.PI * 2)
      ctx.fill()
      break
    }

    case 'fracture': {
      // Snare: sharp rotating diamond burst + impact rays
      const size = 22 + easeOut * scale * 0.72
      ctx.translate(cx, cy)
      ctx.rotate(t * 0.45)
      ctx.globalAlpha = alpha * 0.95
      ctx.lineWidth = 2.5 + effect.velocity * 4
      ctx.beginPath()
      ctx.moveTo(0, -size)
      ctx.lineTo(size * 0.85, 0)
      ctx.lineTo(0, size)
      ctx.lineTo(-size * 0.85, 0)
      ctx.closePath()
      ctx.stroke()

      ctx.globalAlpha = alpha * 0.45
      for (let i = 0; i < 8; i += 1) {
        const angle = (Math.PI * i) / 4
        ctx.beginPath()
        ctx.moveTo(Math.cos(angle) * size * 0.4, Math.sin(angle) * size * 0.4)
        ctx.lineTo(Math.cos(angle) * size * 1.25, Math.sin(angle) * size * 1.25)
        ctx.stroke()
      }
      break
    }

    case 'shimmer': {
      // Closed hi-hat: tight crystalline burst
      const radius = 16 + easeOut * scale * 0.42
      ctx.globalAlpha = alpha * 0.9
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()
      break
    }

    case 'open-halo': {
      // Open hi-hat: double luminous shimmering rings
      const radius = 22 + easeOut * scale * 0.85
      ctx.globalAlpha = alpha * 0.8
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()

      ctx.globalAlpha = alpha * 0.45
      ctx.setLineDash([8, 6])
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 0.7, 0, Math.PI * 2)
      ctx.stroke()
      break
    }

    case 'tom-arc': {
      // Toms: resonant directional arc pair
      const radius = 20 + easeOut * scale * 0.75
      ctx.globalAlpha = alpha * 0.9
      ctx.lineWidth = 3 + effect.velocity * 5
      ctx.beginPath()
      ctx.arc(cx, cy, radius, -Math.PI * 0.8, -Math.PI * 0.2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, radius, Math.PI * 0.2, Math.PI * 0.8)
      ctx.stroke()
      break
    }

    case 'sunburst': {
      // Crash: blooming radial sunburst
      const radius = 30 + easeOut * scale * 1.35
      ctx.globalAlpha = alpha * 0.85
      ctx.lineWidth = 2 + effect.velocity * 3
      for (let i = 0; i < 12; i += 1) {
        const angle = (Math.PI * 2 * i) / 12 + t * 0.3
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(angle) * radius * 0.2, cy + Math.sin(angle) * radius * 0.2)
        ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
        ctx.stroke()
      }
      ctx.globalAlpha = alpha * 0.28
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 0.65, 0, Math.PI * 2)
      ctx.fill()
      break
    }

    case 'bell-ripple': {
      // Ride: concentric crystalline ripples
      const radius = 18 + easeOut * scale * 0.9
      ctx.globalAlpha = alpha * 0.85
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.stroke()

      ctx.globalAlpha = alpha * 0.5
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 0.55, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
  }

  ctx.restore()
}
