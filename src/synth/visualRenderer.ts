import { evaluateEnvelope, evaluateLfo, sampleWaveform } from './modulation'
import {
  resolveLfoVisualTarget,
  type AvSynthPatch,
  type SynthWaveform,
} from './patch'
import type { AvSynthNoteVisual, AvSynthVisualState } from './visualState'

export interface RenderAvSynthStageParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly state: AvSynthVisualState
  readonly patch: AvSynthPatch
  readonly timeSec: number
  readonly bpm: number
  readonly waveformSamples?: Float32Array
}

// Compute normalized filter brightness [0..1] from logarithmic cutoff frequency
function filterBrightness(cutoffHz: number): number {
  const minLog = Math.log2(120)
  const maxLog = Math.log2(12000)
  return Math.max(0, Math.min(1, (Math.log2(Math.max(120, cutoffHz)) - minLog) / (maxLog - minLog)))
}

// Trace a waveform-specific closed silhouette centered at (0, 0)
function traceWaveformShape({
  ctx,
  waveform,
  radius,
  wobble,
  phase,
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly waveform: SynthWaveform
  readonly radius: number
  readonly wobble: number
  readonly phase: number
}): void {
  ctx.beginPath()
  if (waveform === 'sine') {
    const steps = 40
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * Math.PI * 2
      const r = radius * (1 + wobble * 0.14 * Math.sin(a * 3 + phase * Math.PI * 2))
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) {
        ctx.moveTo(px, py)
      } else {
        ctx.lineTo(px, py)
      }
    }
    ctx.closePath()
  } else if (waveform === 'triangle') {
    // Faceted crystalline diamond
    const sides = 6
    for (let i = 0; i <= sides; i += 1) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2 + wobble * 0.25
      const r = i % 2 === 0 ? radius * 1.12 : radius * 0.78
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) {
        ctx.moveTo(px, py)
      } else {
        ctx.lineTo(px, py)
      }
    }
    ctx.closePath()
  } else if (waveform === 'sawtooth') {
    // Sharp serrated star/blade
    const teeth = 10
    for (let i = 0; i <= teeth * 2; i += 1) {
      const a = (i / (teeth * 2)) * Math.PI * 2 + wobble * 0.35
      const r = i % 2 === 0 ? radius * 1.24 : radius * 0.66
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) {
        ctx.moveTo(px, py)
      } else {
        ctx.lineTo(px, py)
      }
    }
    ctx.closePath()
  } else {
    // Crisp stepped square pulse block
    const s = radius * 0.92
    const bevel = Math.max(2, s * 0.14)
    ctx.rotate(wobble * 0.22)
    ctx.roundRect(-s, -s, s * 2, s * 2, bevel)
  }
}

// Render the full Audio/Visual Synth Lab stage with waveform geometry, filter light, and phase-locked LFO
export function renderAvSynthStage({
  ctx,
  width,
  height,
  state,
  patch,
  timeSec,
  bpm,
  waveformSamples,
}: RenderAvSynthStageParams): void {
  renderAvSynthBackdrop({ ctx, width, height, energy: state.energy, patch, timeSec, bpm })
  renderAvSynthLayer({ ctx, width, height, state, patch, timeSec, bpm })

  // Draw compact live audio oscilloscope + LFO phase badge in bottom-left corner
  const lfoEval = evaluateLfo({ lfo: patch.lfo, timeSec, bpm })
  renderTelemetryBadge({
    ctx,
    height,
    patch,
    lfoPhase: lfoEval.phase,
    lfoValue: lfoEval.value,
    lfoFreqHz: lfoEval.frequencyHz,
    waveformSamples,
  })
}

export interface RenderAvSynthBackdropParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly energy: number
  readonly patch: AvSynthPatch
  readonly timeSec: number
  readonly bpm: number
}

// Vertical position of the stage's pitch horizon line
export function avSynthHorizonY(height: number): number {
  return height * 0.76
}

// Paint the patch-tinted backdrop gradient and horizon line
export function renderAvSynthBackdrop({
  ctx,
  width,
  height,
  energy,
  patch,
  timeSec,
  bpm,
}: RenderAvSynthBackdropParams): void {
  const lfoEval = evaluateLfo({ lfo: patch.lfo, timeSec, bpm })
  const visualTarget = resolveLfoVisualTarget(patch.lfo)
  const brightness = filterBrightness(patch.filter.cutoffHz)
  const lfoGlow = visualTarget === 'glow-pulse' ? lfoEval.value : 0
  const lfoHueShift = visualTarget === 'hue-shift' ? lfoEval.value * 55 : 0

  // Backdrop responds to patch hue, filter brightness, and live energy
  const bgHue = (patch.visual.hueBase + lfoHueShift + 360) % 360
  const bgLightTop = Math.round(5 + brightness * 6 + energy * 6)
  const bgLightMid = Math.round(9 + brightness * 10 + energy * 10 + Math.max(0, lfoGlow) * 6)
  const bg = ctx.createLinearGradient(0, 0, 0, height)
  bg.addColorStop(0, `hsl(${bgHue}, 36%, ${bgLightTop}%)`)
  bg.addColorStop(0.58, `hsl(${(bgHue + 24) % 360}, 42%, ${bgLightMid}%)`)
  bg.addColorStop(1, '#060811')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Subtle horizontal pitch-horizon grid line
  const horizonY = avSynthHorizonY(height)
  ctx.save()
  ctx.strokeStyle = `hsla(${bgHue}, 65%, 65%, ${0.14 + energy * 0.18})`
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, horizonY)
  ctx.lineTo(width, horizonY)
  ctx.stroke()
  ctx.restore()
}

export interface RenderAvSynthLayerParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly state: AvSynthVisualState
  readonly patch: AvSynthPatch
  readonly timeSec: number
  readonly bpm: number
}

// Draw one synth voice layer (stage wave, motes, and active notes) over an existing backdrop
export function renderAvSynthLayer({
  ctx,
  width,
  height,
  state,
  patch,
  timeSec,
  bpm,
}: RenderAvSynthLayerParams): void {
  const lfoEval = evaluateLfo({ lfo: patch.lfo, timeSec, bpm })
  const visualTarget = resolveLfoVisualTarget(patch.lfo)
  const brightness = filterBrightness(patch.filter.cutoffHz)
  const resonanceNorm = Math.max(0, Math.min(1, (patch.filter.resonance - 0.5) / 17.5))
  const horizonY = avSynthHorizonY(height)

  // LFO-modulated global visual offsets
  const lfoGlow = visualTarget === 'glow-pulse' ? lfoEval.value : 0
  const lfoScale = visualTarget === 'scale-breath' ? lfoEval.value : 0
  const lfoWobble = visualTarget === 'wobble' ? lfoEval.value : 0
  const lfoDrift = visualTarget === 'drift-sway' ? lfoEval.value : 0
  const lfoHueShift = visualTarget === 'hue-shift' ? lfoEval.value * 55 : 0

  // Render continuous stage wave across the horizon in 'wave' mode (or softly under other modes)
  renderStageWave({
    ctx,
    width,
    height,
    horizonY,
    state,
    patch,
    timeSec,
    lfoValue: lfoEval.value,
    lfoPhase: lfoEval.phase,
    lfoHueShift,
    brightness,
    resonanceNorm,
  })

  // Render trail motes behind active note bodies
  renderMotes({ ctx, width, height, state, lfoHueShift, brightness })

  // Render each active note in the selected render mode
  for (const note of state.notes) {
    const envSample = evaluateEnvelope({
      env: patch.env,
      ageSec: note.ageSec,
      releasedAgeSec: note.releasedAgeSec,
      releaseStartLevel: note.releaseStartLevel,
    })
    if (envSample.level <= 0.005) {
      continue
    }

    renderNoteVisual({
      ctx,
      width,
      height,
      horizonY,
      note,
      patch,
      envLevel: envSample.level,
      brightness,
      resonanceNorm,
      lfoGlow,
      lfoScale,
      lfoWobble,
      lfoDrift,
      lfoHueShift,
      lfoPhase: lfoEval.phase,
      timeSec,
    })
  }
}

function renderStageWave({
  ctx,
  width,
  height,
  horizonY,
  state,
  patch,
  timeSec,
  lfoValue,
  lfoPhase,
  lfoHueShift,
  brightness,
  resonanceNorm,
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly horizonY: number
  readonly state: AvSynthVisualState
  readonly patch: AvSynthPatch
  readonly timeSec: number
  readonly lfoValue: number
  readonly lfoPhase: number
  readonly lfoHueShift: number
  readonly brightness: number
  readonly resonanceNorm: number
}): void {
  const prominent = patch.visual.renderMode === 'wave'
  const baseAmp = (prominent ? height * 0.14 : height * 0.045) * patch.visual.scale
  const activeEnergy = Math.max(prominent ? 0.12 : 0.04, state.energy)
  const amp = baseAmp * activeEnergy * (1 + lfoValue * 0.28)
  const hue = (patch.visual.hueBase + lfoHueShift + 360) % 360
  const layers = patch.osc.unisonVoices
  const points = 96

  ctx.save()
  for (let layerIdx = 0; layerIdx < layers; layerIdx += 1) {
    const spreadOffset = (layerIdx - (layers - 1) / 2) * (patch.osc.detuneCents * 0.012)
    const layerAlpha = (prominent ? 0.65 : 0.25) / (1 + Math.abs(layerIdx - (layers - 1) / 2) * 0.45)
    ctx.beginPath()
    for (let i = 0; i <= points; i += 1) {
      const u = i / points
      const x = u * width
      const cycles = 2.5 + patch.osc.octaveOffset * 0.6 + spreadOffset
      const waveY = sampleWaveform(patch.osc.waveform, u * cycles + timeSec * 0.45 + lfoPhase * 0.25)
      const subY =
        patch.osc.subLevel > 0.05
          ? Math.sin((u * 1.5 + timeSec * 0.22) * Math.PI * 2) * patch.osc.subLevel * 0.45
          : 0
      const y = horizonY - (waveY + subY) * amp
      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    }
    // Soft halo stroke followed by crisp core stroke (avoids costly shadowBlur on tablets)
    ctx.strokeStyle = `hsla(${(hue + layerIdx * 14) % 360}, ${Math.round(70 + brightness * 25)}%, ${Math.round(52 + brightness * 24)}%, ${layerAlpha * 0.28})`
    ctx.lineWidth = prominent ? 7 + resonanceNorm * 3.5 : 4
    ctx.stroke()
    ctx.strokeStyle = `hsla(${(hue + layerIdx * 14) % 360}, ${Math.round(70 + brightness * 25)}%, ${Math.round(52 + brightness * 24)}%, ${layerAlpha})`
    ctx.lineWidth = prominent ? 2.4 + resonanceNorm * 2.2 : 1.4
    ctx.stroke()
  }
  ctx.restore()
}

function renderMotes({
  ctx,
  width,
  height,
  state,
  lfoHueShift,
  brightness,
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly state: AvSynthVisualState
  readonly lfoHueShift: number
  readonly brightness: number
}): void {
  ctx.save()
  for (const mote of state.motes) {
    const alpha = Math.max(0, 1 - mote.ageSec / mote.durationSec) * 0.72
    const hue = (mote.hue + lfoHueShift + 360) % 360
    ctx.fillStyle = `hsla(${hue}, 88%, ${Math.round(55 + brightness * 25)}%, ${alpha})`
    ctx.beginPath()
    ctx.arc(mote.x * width, mote.y * height, mote.size * alpha, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function renderNoteVisual({
  ctx,
  width,
  height,
  horizonY,
  note,
  patch,
  envLevel,
  brightness,
  resonanceNorm,
  lfoGlow,
  lfoScale,
  lfoWobble,
  lfoDrift,
  lfoHueShift,
  lfoPhase,
  timeSec,
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly horizonY: number
  readonly note: AvSynthNoteVisual
  readonly patch: AvSynthPatch
  readonly envLevel: number
  readonly brightness: number
  readonly resonanceNorm: number
  readonly lfoGlow: number
  readonly lfoScale: number
  readonly lfoWobble: number
  readonly lfoDrift: number
  readonly lfoHueShift: number
  readonly lfoPhase: number
  readonly timeSec: number
}): void {
  const cx = note.x * width + lfoDrift * 28
  const cy = note.y * height + Math.sin(timeSec * 2 + note.id) * 3
  const hue = (patch.visual.hueBase + note.normPitch * patch.visual.hueSpread + lfoHueShift + 360) % 360
  const sat = Math.round(62 + brightness * 34)
  const light = Math.round(44 + brightness * 28 + Math.max(0, lfoGlow) * 14)
  const alpha = Math.min(1, envLevel * (0.6 + note.velocity * 0.45))
  const scaleFactor = patch.visual.scale * (1 + lfoScale * 0.24)
  const baseRadius = (18 + note.velocity * 26) * (0.45 + envLevel * 0.75) * scaleFactor
  const glowWidth = Math.max(2, (3 + brightness * 5 + lfoGlow * 3) * envLevel)

  ctx.save()

  // Grounded sub-oscillator aura ring beneath the main voice when subLevel > 0
  if (patch.osc.subLevel > 0.05) {
    ctx.save()
    ctx.strokeStyle = `hsla(${(hue + 180) % 360}, 75%, 58%, ${alpha * patch.osc.subLevel * 0.48})`
    ctx.lineWidth = 2 + patch.osc.subLevel * 3
    ctx.beginPath()
    ctx.arc(cx, cy, baseRadius * (1.35 + patch.osc.subLevel * 0.35), 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Render mode branches: pillars, ribbons, or orbs/wave-anchored glyphs
  if (patch.visual.renderMode === 'pillars') {
    const colWidth = baseRadius * 0.85
    const colHeight = Math.max(24, (horizonY - cy + 40) * envLevel * (1 + lfoScale * 0.2))
    const unison = patch.osc.unisonVoices
    for (let u = 0; u < unison; u += 1) {
      const offset = (u - (unison - 1) / 2) * (patch.osc.detuneCents * 0.55 + 6)
      ctx.save()
      ctx.fillStyle = `hsla(${(hue + u * 10) % 360}, ${sat}%, ${light}%, ${alpha * (u === 0 ? 0.52 : 0.32)})`
      ctx.fillStyle = `hsla(${(hue + u * 10) % 360}, ${sat}%, ${light}%, ${alpha * (u === 0 ? 0.52 : 0.32)})`
      const x = cx + offset - colWidth * 0.5 + lfoWobble * 8
      const y = horizonY - colHeight
      ctx.beginPath()
      ctx.roundRect(x, y, colWidth, colHeight, patch.osc.waveform === 'square' ? 3 : colWidth * 0.45)
      ctx.fill()
      ctx.strokeStyle = `hsla(${hue}, 92%, 64%, ${alpha * 0.24})`
      ctx.lineWidth = glowWidth * 2
      ctx.stroke()
      ctx.strokeStyle = `hsla(${hue}, 95%, ${Math.min(92, light + 18)}%, ${alpha * (0.4 + resonanceNorm * 0.6)})`
      ctx.lineWidth = 1.4 + resonanceNorm * 2.4
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
    return
  }

  if (patch.visual.renderMode === 'ribbons') {
    const ribbonLen = Math.min(width * 0.45, (70 + note.ageSec * 140) * (0.4 + patch.visual.trailLength * 0.9))
    const segments = 28
    ctx.save()
    ctx.beginPath()
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments
      const rx = cx - t * ribbonLen
      const ry =
        cy +
        sampleWaveform(patch.osc.waveform, t * 2.2 - timeSec * 1.6 + lfoPhase) *
          (8 + note.velocity * 14 + Math.abs(lfoWobble) * 16) *
          (1 - t * 0.4)
      if (i === 0) {
        ctx.moveTo(rx, ry)
      } else {
        ctx.lineTo(rx, ry)
      }
    }
    const coreWidth = 3 + envLevel * 5 * scaleFactor
    ctx.lineCap = 'round'
    ctx.strokeStyle = `hsla(${hue}, 92%, 65%, ${alpha * 0.22})`
    ctx.lineWidth = coreWidth + glowWidth * 2
    ctx.stroke()
    ctx.strokeStyle = `hsla(${hue}, ${sat}%, ${light}%, ${alpha * 0.85})`
    ctx.lineWidth = coreWidth
    ctx.stroke()
    ctx.restore()
  }

  // Primary waveform-sculpted glyph (with unison detune echoes)
  const unison = patch.osc.unisonVoices
  for (let u = 0; u < unison; u += 1) {
    const spread = (u - (unison - 1) / 2) * (patch.osc.detuneCents * 0.65 + 4)
    const isCenter = u === Math.floor(unison / 2)
    ctx.save()
    ctx.translate(cx + spread, cy + (u - (unison - 1) / 2) * 3)
    traceWaveformShape({
      ctx,
      waveform: patch.osc.waveform,
      radius: isCenter ? baseRadius : baseRadius * 0.84,
      wobble: lfoWobble,
      phase: lfoPhase + u * 0.15,
    })
    ctx.fillStyle = `hsla(${(hue + u * 12) % 360}, ${sat}%, ${light}%, ${alpha * (isCenter ? 0.42 : 0.22)})`
    ctx.fill()
    ctx.strokeStyle = `hsla(${hue}, 94%, 64%, ${alpha * 0.22})`
    ctx.lineWidth = glowWidth * 2
    ctx.stroke()
    ctx.strokeStyle = `hsla(${(hue + u * 12) % 360}, 95%, ${Math.min(94, light + 22)}%, ${alpha * (0.55 + resonanceNorm * 0.45)})`
    ctx.lineWidth = 1.6 + resonanceNorm * 3.0
    ctx.stroke()
    ctx.restore()
  }

  ctx.restore()
}

function renderTelemetryBadge({
  ctx,
  height,
  patch,
  lfoPhase,
  lfoValue,
  lfoFreqHz,
  waveformSamples,
}: {
  readonly ctx: CanvasRenderingContext2D
  readonly height: number
  readonly patch: AvSynthPatch
  readonly lfoPhase: number
  readonly lfoValue: number
  readonly lfoFreqHz: number
  readonly waveformSamples?: Float32Array
}): void {
  const boxW = 192
  const boxH = 56
  const x = 16
  const y = height - boxH - 16
  const hue = patch.visual.hueBase

  ctx.save()
  ctx.fillStyle = 'rgba(7, 11, 22, 0.72)'
  ctx.strokeStyle = 'rgba(148, 178, 224, 0.24)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(x, y, boxW, boxH, 10)
  ctx.fill()
  ctx.stroke()

  // Live audio oscilloscope trace
  const scopeX = x + 10
  const scopeY = y + 10
  const scopeW = 112
  const scopeH = 36
  ctx.strokeStyle = `hsl(${hue}, 88%, 68%)`
  ctx.lineWidth = 1.5
  ctx.beginPath()
  const count = waveformSamples?.length ?? 0
  if (count > 1) {
    for (let i = 0; i < count; i += 2) {
      const px = scopeX + (i / (count - 1)) * scopeW
      const py = scopeY + scopeH * 0.5 - waveformSamples![i] * (scopeH * 0.46)
      if (i === 0) {
        ctx.moveTo(px, py)
      } else {
        ctx.lineTo(px, py)
      }
    }
  } else {
    ctx.moveTo(scopeX, scopeY + scopeH * 0.5)
    ctx.lineTo(scopeX + scopeW, scopeY + scopeH * 0.5)
  }
  ctx.stroke()

  // LFO phase dial & target readout on the right side of the badge
  const dialX = x + boxW - 34
  const dialY = y + boxH * 0.5
  const dialR = 14
  ctx.strokeStyle = 'rgba(148, 178, 224, 0.28)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(dialX, dialY, dialR, 0, Math.PI * 2)
  ctx.stroke()

  if (patch.lfo.enabled) {
    const angle = lfoPhase * Math.PI * 2 - Math.PI / 2
    ctx.fillStyle = `hsl(${(hue + 40) % 360}, 92%, 70%)`
    ctx.beginPath()
    ctx.arc(
      dialX + Math.cos(angle) * dialR * 0.72,
      dialY + Math.sin(angle) * dialR * 0.72,
      3.2 + Math.abs(lfoValue) * 2.2,
      0,
      Math.PI * 2,
    )
    ctx.fill()
  }

  ctx.fillStyle = 'rgba(218, 232, 250, 0.78)'
  ctx.font = '600 10px Inter, ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(
    patch.lfo.enabled ? `${lfoFreqHz.toFixed(1)}Hz` : 'LFO OFF',
    dialX,
    y + boxH - 4,
  )
  ctx.restore()
}
