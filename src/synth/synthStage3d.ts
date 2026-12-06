import * as THREE from 'three'
import { WebGLStageEngine } from '../game/traversal3d/engine'
import { getToonGradientMap } from '../game/traversal3d/celMaterial'
import { evaluateEnvelope, evaluateLfo, sampleWaveform } from './modulation'
import {
  resolveLfoVisualTarget,
  type AvSynthPatch,
  type SynthWaveform,
} from './patch'
import type { AvSynthVisualState } from './visualState'

export interface RenderSynthStage3DParams {
  readonly state: AvSynthVisualState
  readonly patch: AvSynthPatch
  readonly timeSec: number
  readonly bpm: number
  readonly waveformSamples?: Float32Array
}

const MAX_NOTE_SLOTS = 96
const MAX_RIBBON_SLOTS = 48
const MAX_SUB_RING_SLOTS = 48
const MAX_MOTE_INSTANCES = 260
const MAX_WAVE_LAYERS = 5
const WAVE_POINTS = 96
const RIBBON_POINTS = 28
const SCOPE_POINTS = 128
const HORIZON_NORM_Y = 0.76

// Compute normalized filter brightness [0..1] from logarithmic cutoff frequency
function filterBrightness(cutoffHz: number): number {
  const minLog = Math.log2(120)
  const maxLog = Math.log2(12000)
  return Math.max(0, Math.min(1, (Math.log2(Math.max(120, cutoffHz)) - minLog) / (maxLog - minLog)))
}

// Build a sharp 10-point serrated star prism geometry for the sawtooth waveform
function createSawStarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const teeth = 10
  for (let i = 0; i <= teeth * 2; i += 1) {
    const a = (i / (teeth * 2)) * Math.PI * 2
    const r = i % 2 === 0 ? 1.2 : 0.62
    const px = Math.cos(a) * r
    const py = Math.sin(a) * r
    if (i === 0) {
      shape.moveTo(px, py)
    } else {
      shape.lineTo(px, py)
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.45,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  })
  geo.center()
  return geo
}

// Pooled Three.js cel-shaded renderer for Synth Lab visuals and live oscilloscope
export class SynthStage3D {
  private readonly engine: WebGLStageEngine
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.OrthographicCamera
  private readonly gradientMap: THREE.DataTexture
  private readonly clearColor = new THREE.Color('#090d1a')
  private readonly tempColor = new THREE.Color()
  private readonly dummy = new THREE.Object3D()

  // Waveform-specific shared geometries
  private readonly waveformGeometries: Record<SynthWaveform, THREE.BufferGeometry>
  private readonly pillarGeometry: THREE.BufferGeometry
  private readonly ringGeometry: THREE.BufferGeometry
  private readonly moteGeometry: THREE.BufferGeometry

  // Pooled scene objects (zero per-frame allocations)
  private readonly horizonLine: THREE.Line
  private readonly waveLines: { line: THREE.Line; positions: Float32Array; material: THREE.LineBasicMaterial }[] = []
  private readonly noteMeshes: { mesh: THREE.Mesh; material: THREE.MeshToonMaterial }[] = []
  private readonly subRings: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }[] = []
  private readonly ribbonLines: { line: THREE.Line; positions: Float32Array; material: THREE.LineBasicMaterial }[] = []
  private readonly moteMesh: THREE.InstancedMesh
  private readonly scopeLine: THREE.Line
  private readonly scopePositions: Float32Array
  private readonly scopeMaterial: THREE.LineBasicMaterial
  private readonly lfoDot: THREE.Mesh
  private readonly lfoDotMaterial: THREE.MeshBasicMaterial

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new WebGLStageEngine(canvas)
    this.camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, -40, 60)
    this.camera.position.set(0, 0, 20)
    this.camera.lookAt(0, 0, 0)
    this.gradientMap = getToonGradientMap()

    // Studio three-point cel lighting
    const hemi = new THREE.HemisphereLight('#d8e8ff', '#1a2238', 0.9)
    const key = new THREE.DirectionalLight('#fff8eb', 1.35)
    key.position.set(5, 8, 12)
    const rim = new THREE.DirectionalLight('#60a5fa', 0.65)
    rim.position.set(-6, -3, 8)
    this.scene.add(hemi, key, rim)

    // Shared geometries for waveforms, pillars, rings, and motes
    this.waveformGeometries = {
      sine: new THREE.SphereGeometry(1, 20, 14),
      triangle: new THREE.OctahedronGeometry(1.12, 0),
      sawtooth: createSawStarGeometry(),
      square: new THREE.BoxGeometry(1.65, 1.65, 1.65),
    }
    this.pillarGeometry = new THREE.BoxGeometry(1, 1, 1)
    this.ringGeometry = new THREE.TorusGeometry(1, 0.08, 8, 28)
    this.moteGeometry = new THREE.SphereGeometry(1, 8, 6)

    // Pitch horizon line
    const horizonGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1, 0, -2),
      new THREE.Vector3(1, 0, -2),
    ])
    this.horizonLine = new THREE.Line(
      horizonGeo,
      new THREE.LineBasicMaterial({ color: '#60a5fa', transparent: true, opacity: 0.25 }),
    )
    this.scene.add(this.horizonLine)

    // Unison stage wave lines
    for (let i = 0; i < MAX_WAVE_LAYERS; i += 1) {
      const positions = new Float32Array((WAVE_POINTS + 1) * 3)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const material = new THREE.LineBasicMaterial({
        color: '#60a5fa',
        transparent: true,
        opacity: 0.5,
      })
      const line = new THREE.Line(geo, material)
      line.visible = false
      this.scene.add(line)
      this.waveLines.push({ line, positions, material })
    }

    // Pooled note bodies (orbs, stars, prisms, cubes, or pillars)
    for (let i = 0; i < MAX_NOTE_SLOTS; i += 1) {
      const material = new THREE.MeshToonMaterial({
        color: '#60a5fa',
        gradientMap: this.gradientMap,
        transparent: true,
        opacity: 0.9,
      })
      const mesh = new THREE.Mesh(this.waveformGeometries.sine, material)
      mesh.visible = false
      this.scene.add(mesh)
      this.noteMeshes.push({ mesh, material })
    }

    // Pooled sub-oscillator aura rings
    for (let i = 0; i < MAX_SUB_RING_SLOTS; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0.45,
      })
      const mesh = new THREE.Mesh(this.ringGeometry, material)
      mesh.visible = false
      this.scene.add(mesh)
      this.subRings.push({ mesh, material })
    }

    // Pooled ribbon trails
    for (let i = 0; i < MAX_RIBBON_SLOTS; i += 1) {
      const positions = new Float32Array((RIBBON_POINTS + 1) * 3)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const material = new THREE.LineBasicMaterial({
        color: '#60a5fa',
        transparent: true,
        opacity: 0.8,
      })
      const line = new THREE.Line(geo, material)
      line.visible = false
      this.scene.add(line)
      this.ribbonLines.push({ line, positions, material })
    }

    // Instanced trail motes
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.78,
    })
    this.moteMesh = new THREE.InstancedMesh(this.moteGeometry, moteMat, MAX_MOTE_INSTANCES)
    this.moteMesh.count = 0
    this.moteMesh.frustumCulled = false
    this.scene.add(this.moteMesh)

    // Live audio oscilloscope trace + LFO pulse dot in bottom-left viewport corner
    this.scopePositions = new Float32Array(SCOPE_POINTS * 3)
    const scopeGeo = new THREE.BufferGeometry()
    scopeGeo.setAttribute('position', new THREE.BufferAttribute(this.scopePositions, 3))
    this.scopeMaterial = new THREE.LineBasicMaterial({ color: '#60a5fa' })
    this.scopeLine = new THREE.Line(scopeGeo, this.scopeMaterial)
    this.scene.add(this.scopeLine)

    this.lfoDotMaterial = new THREE.MeshBasicMaterial({ color: '#f8fafc' })
    this.lfoDot = new THREE.Mesh(this.moteGeometry, this.lfoDotMaterial)
    this.scene.add(this.lfoDot)
  }

  // Render one Synth Lab frame in cel-shaded Three.js
  render({ state, patch, timeSec, bpm, waveformSamples }: RenderSynthStage3DParams): void {
    const { width, height } = this.engine.getSize()
    if (width <= 0 || height <= 0) {
      return
    }

    // Map normalized [0..1] stage coordinates to orthographic world units with height = 10
    const aspect = width / Math.max(1, height)
    const worldH = 10
    const worldW = worldH * aspect
    const halfW = worldW * 0.5
    const halfH = worldH * 0.5
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.updateProjectionMatrix()

    const toWorldX = (nx: number) => (nx - 0.5) * worldW
    const toWorldY = (ny: number) => (0.5 - ny) * worldH
    const horizonY = toWorldY(HORIZON_NORM_Y)

    // Evaluate phase-locked LFO and filter brightness
    const lfoEval = evaluateLfo({ lfo: patch.lfo, timeSec, bpm })
    const visualTarget = resolveLfoVisualTarget(patch.lfo)
    const brightness = filterBrightness(patch.filter.cutoffHz)
    const lfoGlow = visualTarget === 'glow-pulse' ? lfoEval.value : 0
    const lfoScale = visualTarget === 'scale-breath' ? lfoEval.value : 0
    const lfoWobble = visualTarget === 'wobble' ? lfoEval.value : 0
    const lfoDrift = visualTarget === 'drift-sway' ? lfoEval.value : 0
    const lfoHueShift = visualTarget === 'hue-shift' ? lfoEval.value * 55 : 0

    // Tint background from patch hue, filter brightness, and live energy
    const bgHue = ((patch.visual.hueBase + lfoHueShift + 360) % 360) / 360
    const bgLight = Math.min(0.24, 0.06 + brightness * 0.07 + state.energy * 0.08 + Math.max(0, lfoGlow) * 0.03)
    this.clearColor.setHSL(bgHue, 0.42, bgLight)
    this.engine.renderer.setClearColor(this.clearColor, 1)

    // Position horizon grid line
    this.horizonLine.position.set(0, horizonY, -2)
    this.horizonLine.scale.set(halfW, 1, 1)
    const horizonMat = this.horizonLine.material as THREE.LineBasicMaterial
    horizonMat.color.setHSL(bgHue, 0.65, 0.65)
    horizonMat.opacity = 0.16 + state.energy * 0.22

    // Update continuous stage wave lines
    this.updateStageWaves({
      worldW,
      worldH,
      horizonY,
      state,
      patch,
      timeSec,
      lfoValue: lfoEval.value,
      lfoPhase: lfoEval.phase,
      lfoHueShift,
      brightness,
    })

    // Update instanced trail motes
    this.updateMotes({ toWorldX, toWorldY, state, lfoHueShift, brightness })

    // Update active 3D note bodies, pillars, aura rings, and ribbons
    this.updateNotes({
      worldW,
      horizonY,
      toWorldX,
      toWorldY,
      state,
      patch,
      timeSec,
      brightness,
      lfoGlow,
      lfoScale,
      lfoWobble,
      lfoDrift,
      lfoHueShift,
      lfoPhase: lfoEval.phase,
    })

    // Update bottom-left live oscilloscope trace and LFO indicator
    this.updateOscilloscope({
      halfW,
      halfH,
      hue: patch.visual.hueBase,
      lfoValue: lfoEval.value,
      waveformSamples,
    })

    this.engine.render(this.scene, this.camera)
  }

  private updateStageWaves({
    worldW,
    worldH,
    horizonY,
    state,
    patch,
    timeSec,
    lfoValue,
    lfoPhase,
    lfoHueShift,
    brightness,
  }: {
    readonly worldW: number
    readonly worldH: number
    readonly horizonY: number
    readonly state: AvSynthVisualState
    readonly patch: AvSynthPatch
    readonly timeSec: number
    readonly lfoValue: number
    readonly lfoPhase: number
    readonly lfoHueShift: number
    readonly brightness: number
  }): void {
    const prominent = patch.visual.renderMode === 'wave'
    const baseAmp = (prominent ? worldH * 0.15 : worldH * 0.045) * patch.visual.scale
    const activeEnergy = Math.max(prominent ? 0.12 : 0.04, state.energy)
    const amp = baseAmp * activeEnergy * (1 + lfoValue * 0.28)
    const layers = Math.min(MAX_WAVE_LAYERS, patch.osc.unisonVoices)
    const halfW = worldW * 0.5

    for (let layerIdx = 0; layerIdx < MAX_WAVE_LAYERS; layerIdx += 1) {
      const slot = this.waveLines[layerIdx]
      if (layerIdx >= layers) {
        slot.line.visible = false
        continue
      }
      slot.line.visible = true
      const spreadOffset = (layerIdx - (layers - 1) / 2) * (patch.osc.detuneCents * 0.012)
      const hue = ((patch.visual.hueBase + lfoHueShift + layerIdx * 14 + 360) % 360) / 360
      slot.material.color.setHSL(hue, 0.72 + brightness * 0.24, 0.54 + brightness * 0.22)
      slot.material.opacity =
        (prominent ? 0.78 : 0.3) / (1 + Math.abs(layerIdx - (layers - 1) / 2) * 0.4)

      for (let i = 0; i <= WAVE_POINTS; i += 1) {
        const u = i / WAVE_POINTS
        const x = -halfW + u * worldW
        const cycles = 2.5 + patch.osc.octaveOffset * 0.6 + spreadOffset
        const waveY = sampleWaveform(
          patch.osc.waveform,
          u * cycles + timeSec * 0.45 + lfoPhase * 0.25,
        )
        const subY =
          patch.osc.subLevel > 0.05
            ? Math.sin((u * 1.5 + timeSec * 0.22) * Math.PI * 2) * patch.osc.subLevel * 0.45
            : 0
        const y = horizonY + (waveY + subY) * amp
        const idx = i * 3
        slot.positions[idx] = x
        slot.positions[idx + 1] = y
        slot.positions[idx + 2] = -1.2 + layerIdx * 0.08
      }
      slot.line.geometry.attributes.position.needsUpdate = true
    }
  }

  private updateMotes({
    toWorldX,
    toWorldY,
    state,
    lfoHueShift,
    brightness,
  }: {
    readonly toWorldX: (nx: number) => number
    readonly toWorldY: (ny: number) => number
    readonly state: AvSynthVisualState
    readonly lfoHueShift: number
    readonly brightness: number
  }): void {
    const count = Math.min(MAX_MOTE_INSTANCES, state.motes.length)
    for (let i = 0; i < count; i += 1) {
      const mote = state.motes[i]
      const alpha = Math.max(0, 1 - mote.ageSec / mote.durationSec)
      const radius = Math.max(0.01, mote.size * 0.025 * alpha)
      this.dummy.position.set(toWorldX(mote.x), toWorldY(mote.y), -0.6)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.scale.setScalar(radius)
      this.dummy.updateMatrix()
      this.moteMesh.setMatrixAt(i, this.dummy.matrix)

      const hue = ((mote.hue + lfoHueShift + 360) % 360) / 360
      this.tempColor.setHSL(hue, 0.88, 0.55 + brightness * 0.25)
      this.moteMesh.setColorAt(i, this.tempColor)
    }
    this.moteMesh.count = count
    this.moteMesh.instanceMatrix.needsUpdate = true
    if (this.moteMesh.instanceColor) {
      this.moteMesh.instanceColor.needsUpdate = true
    }
  }

  private updateNotes({
    worldW,
    horizonY,
    toWorldX,
    toWorldY,
    state,
    patch,
    timeSec,
    brightness,
    lfoGlow,
    lfoScale,
    lfoWobble,
    lfoDrift,
    lfoHueShift,
    lfoPhase,
  }: {
    readonly worldW: number
    readonly horizonY: number
    readonly toWorldX: (nx: number) => number
    readonly toWorldY: (ny: number) => number
    readonly state: AvSynthVisualState
    readonly patch: AvSynthPatch
    readonly timeSec: number
    readonly brightness: number
    readonly lfoGlow: number
    readonly lfoScale: number
    readonly lfoWobble: number
    readonly lfoDrift: number
    readonly lfoHueShift: number
    readonly lfoPhase: number
  }): void {
    let meshIdx = 0
    let ringIdx = 0
    let ribbonIdx = 0
    const waveformGeo = this.waveformGeometries[patch.osc.waveform]
    const unison = patch.osc.unisonVoices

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

      const cx = toWorldX(note.x) + lfoDrift * 0.55
      const cy = toWorldY(note.y) + Math.sin(timeSec * 2 + note.id) * 0.08
      const hueDeg =
        (patch.visual.hueBase + note.normPitch * patch.visual.hueSpread + lfoHueShift + 360) % 360
      const sat = 0.65 + brightness * 0.32
      const light = Math.min(0.84, 0.46 + brightness * 0.26 + Math.max(0, lfoGlow) * 0.14)
      const alpha = Math.min(1, envSample.level * (0.65 + note.velocity * 0.4))
      const scaleFactor = patch.visual.scale * (1 + lfoScale * 0.24)
      const baseRadius = (0.34 + note.velocity * 0.44) * (0.45 + envSample.level * 0.75) * scaleFactor

      // Sub-oscillator aura ring
      if (patch.osc.subLevel > 0.05 && ringIdx < MAX_SUB_RING_SLOTS) {
        const ring = this.subRings[ringIdx++]
        ring.mesh.visible = true
        ring.mesh.position.set(cx, cy, -0.3)
        ring.mesh.scale.setScalar(baseRadius * (1.35 + patch.osc.subLevel * 0.35))
        ring.material.color.setHSL(((hueDeg + 180) % 360) / 360, 0.75, 0.58)
        ring.material.opacity = alpha * patch.osc.subLevel * 0.55
      }

      // Pillars mode: rising 3D cel-shaded columns anchored on the pitch horizon
      if (patch.visual.renderMode === 'pillars') {
        const colW = baseRadius * 0.9
        const colH = Math.max(0.5, (cy - horizonY + 0.8) * envSample.level * (1 + lfoScale * 0.2))
        for (let u = 0; u < unison && meshIdx < MAX_NOTE_SLOTS; u += 1) {
          const slot = this.noteMeshes[meshIdx++]
          const offset = (u - (unison - 1) / 2) * (patch.osc.detuneCents * 0.012 + 0.14)
          slot.mesh.visible = true
          if (slot.mesh.geometry !== this.pillarGeometry) {
            slot.mesh.geometry = this.pillarGeometry
          }
          slot.mesh.position.set(cx + offset + lfoWobble * 0.16, horizonY + colH * 0.5, u * 0.15)
          slot.mesh.rotation.set(0, timeSec * 0.4 + u * 0.3, 0)
          slot.mesh.scale.set(colW, colH, colW)
          slot.material.color.setHSL(((hueDeg + u * 10) % 360) / 360, sat, light)
          slot.material.opacity = alpha * (u === 0 ? 0.92 : 0.55)
        }
        continue
      }

      // Ribbons mode: trailing 3D waveform line behind each active note
      if (patch.visual.renderMode === 'ribbons' && ribbonIdx < MAX_RIBBON_SLOTS) {
        const ribbon = this.ribbonLines[ribbonIdx++]
        ribbon.line.visible = true
        const ribbonLen = Math.min(
          worldW * 0.45,
          (1.4 + note.ageSec * 2.4) * (0.4 + patch.visual.trailLength * 0.9),
        )
        for (let i = 0; i <= RIBBON_POINTS; i += 1) {
          const t = i / RIBBON_POINTS
          const rx = cx - t * ribbonLen
          const ry =
            cy +
            sampleWaveform(patch.osc.waveform, t * 2.2 - timeSec * 1.6 + lfoPhase) *
              (0.18 + note.velocity * 0.26 + Math.abs(lfoWobble) * 0.3) *
              (1 - t * 0.4)
          const idx = i * 3
          ribbon.positions[idx] = rx
          ribbon.positions[idx + 1] = ry
          ribbon.positions[idx + 2] = -0.15
        }
        ribbon.line.geometry.attributes.position.needsUpdate = true
        ribbon.material.color.setHSL(hueDeg / 360, sat, light)
        ribbon.material.opacity = alpha * 0.85
      }

      // Primary 3D waveform-sculpted cel-shaded body (with unison detune echoes)
      for (let u = 0; u < unison && meshIdx < MAX_NOTE_SLOTS; u += 1) {
        const slot = this.noteMeshes[meshIdx++]
        const spread = (u - (unison - 1) / 2) * (patch.osc.detuneCents * 0.015 + 0.12)
        const isCenter = u === Math.floor(unison / 2)
        const r = isCenter ? baseRadius : baseRadius * 0.82
        slot.mesh.visible = true
        if (slot.mesh.geometry !== waveformGeo) {
          slot.mesh.geometry = waveformGeo
        }
        slot.mesh.position.set(cx + spread, cy + (u - (unison - 1) / 2) * 0.08, isCenter ? 0.4 : 0)
        slot.mesh.rotation.set(
          timeSec * 0.7 + lfoWobble * 0.4,
          timeSec * 1.1 + note.id * 0.5,
          lfoWobble * 0.3,
        )
        slot.mesh.scale.setScalar(r)
        slot.material.color.setHSL(((hueDeg + u * 12) % 360) / 360, sat, light)
        slot.material.opacity = alpha * (isCenter ? 0.96 : 0.45)
      }
    }

    // Hide unused pooled slots
    for (let i = meshIdx; i < MAX_NOTE_SLOTS; i += 1) {
      this.noteMeshes[i].mesh.visible = false
    }
    for (let i = ringIdx; i < MAX_SUB_RING_SLOTS; i += 1) {
      this.subRings[i].mesh.visible = false
    }
    for (let i = ribbonIdx; i < MAX_RIBBON_SLOTS; i += 1) {
      this.ribbonLines[i].line.visible = false
    }
  }

  private updateOscilloscope({
    halfW,
    halfH,
    hue,
    lfoValue,
    waveformSamples,
  }: {
    readonly halfW: number
    readonly halfH: number
    readonly hue: number
    readonly lfoValue: number
    readonly waveformSamples?: Float32Array
  }): void {
    const scopeW = Math.min(3.4, halfW * 0.48)
    const scopeH = 0.75
    const startX = -halfW + 0.45
    const baseY = -halfH + 0.75
    const count = waveformSamples?.length ?? 0

    for (let i = 0; i < SCOPE_POINTS; i += 1) {
      const u = i / (SCOPE_POINTS - 1)
      const sample =
        count > 1 ? waveformSamples![Math.min(count - 1, Math.floor(u * (count - 1)))] : 0
      const idx = i * 3
      this.scopePositions[idx] = startX + u * scopeW
      this.scopePositions[idx + 1] = baseY + sample * scopeH
      this.scopePositions[idx + 2] = 4
    }
    this.scopeLine.geometry.attributes.position.needsUpdate = true
    this.scopeMaterial.color.setHSL(((hue + 360) % 360) / 360, 0.88, 0.68)

    // LFO pulse dot next to the oscilloscope
    this.lfoDot.position.set(startX + scopeW + 0.35, baseY + lfoValue * 0.25, 4)
    this.lfoDot.scale.setScalar(0.11 + Math.max(0, lfoValue) * 0.05)
    this.lfoDotMaterial.color.setHSL(((hue + 360) % 360) / 360, 0.9, 0.72)
  }

  dispose(): void {
    this.horizonLine.geometry.dispose()
    ;(this.horizonLine.material as THREE.Material).dispose()
    for (const wave of this.waveLines) {
      wave.line.geometry.dispose()
      wave.material.dispose()
    }
    for (const slot of this.noteMeshes) {
      slot.material.dispose()
    }
    for (const ring of this.subRings) {
      ring.material.dispose()
    }
    for (const ribbon of this.ribbonLines) {
      ribbon.line.geometry.dispose()
      ribbon.material.dispose()
    }
    this.scopeLine.geometry.dispose()
    this.scopeMaterial.dispose()
    this.lfoDotMaterial.dispose()
    ;(this.moteMesh.material as THREE.Material).dispose()
    for (const geo of Object.values(this.waveformGeometries)) {
      geo.dispose()
    }
    this.pillarGeometry.dispose()
    this.ringGeometry.dispose()
    this.moteGeometry.dispose()
    this.engine.dispose()
  }
}
