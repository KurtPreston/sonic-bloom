import * as THREE from 'three'
import type { SectionRun, SongSection } from '../../music-core'
import type { GameSession } from '../gameSession'
import { formatBeatRulerLabel } from '../traversal/encounters'
import { CelMaterialCache } from './celMaterial'
import type { SpriteLabelPool } from './spriteLabels'

export interface SectionDrawSlice3D {
  readonly runId: number | null
  readonly section: SongSection
  readonly startBeat: number
  readonly preview: boolean
}

export const TRACK_DEPTH = 2.2
const GROUND_THICKNESS = 1.6

// Cel-shaded 3D chord-colored track, scrolling beat grid, downbeat pillars, and Section Gate arch
export class TraversalWorld3D {
  private readonly root = new THREE.Group()
  private readonly materials: CelMaterialCache
  private readonly baseGround: THREE.Mesh
  private readonly chordPool: { block: THREE.Mesh; trim: THREE.Mesh }[] = []
  private readonly pillarPool: THREE.Mesh[] = []
  private readonly beatTickPool: THREE.Mesh[] = []

  // Section gate arch parts
  private readonly gateGroup = new THREE.Group()
  private readonly gateLeftPost: THREE.Mesh
  private readonly gateRightPost: THREE.Mesh
  private readonly gateTopBeam: THREE.Mesh

  // Shared unit geometries (scaled per instance to avoid any per-frame geometry allocation)
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1)
  private readonly pillarGeo = new THREE.PlaneGeometry(0.18, 2.7)
  private readonly tickGeo = new THREE.BoxGeometry(0.03, 0.025, TRACK_DEPTH * 0.94)
  private readonly halfTickGeo = new THREE.BoxGeometry(0.02, 0.02, TRACK_DEPTH * 0.36)

  private readonly pillarMaterial = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  private readonly wholeTickMaterial = new THREE.MeshBasicMaterial({
    color: '#93c5fd',
    transparent: true,
    opacity: 0.26,
  })
  private readonly downbeatTickMaterial = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0.72,
  })
  private readonly halfTickMaterial = new THREE.MeshBasicMaterial({
    color: '#94a3b8',
    transparent: true,
    opacity: 0.35,
  })

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.materials = materials
    this.root.name = 'traversal-world'
    parent.add(this.root)

    // Continuous dark foundation slab beneath the chord blocks
    const baseMat = this.materials.getToon({ color: '#0d1326' })
    this.baseGround = new THREE.Mesh(this.unitBox, baseMat)
    this.baseGround.scale.set(60, GROUND_THICKNESS, TRACK_DEPTH)
    this.baseGround.position.set(6, -GROUND_THICKNESS * 0.5 - 0.02, 0)
    this.root.add(this.baseGround)

    // Glowing 3D Section Gate arch straddling the runway
    const gateMat = this.materials.getToon({ color: '#fbbf24', emissive: '#fbbf24', emissiveIntensity: 0.45 })
    this.gateLeftPost = new THREE.Mesh(this.unitBox, gateMat)
    this.gateLeftPost.scale.set(0.12, 2.35, 0.14)
    this.gateLeftPost.position.set(0, 1.175, -TRACK_DEPTH * 0.44)

    this.gateRightPost = new THREE.Mesh(this.unitBox, gateMat)
    this.gateRightPost.scale.set(0.12, 2.35, 0.14)
    this.gateRightPost.position.set(0, 1.175, TRACK_DEPTH * 0.44)

    this.gateTopBeam = new THREE.Mesh(this.unitBox, gateMat)
    this.gateTopBeam.scale.set(0.16, 0.14, TRACK_DEPTH * 0.98)
    this.gateTopBeam.position.set(0, 2.35, 0)

    this.gateGroup.add(this.gateLeftPost, this.gateRightPost, this.gateTopBeam)
    this.root.add(this.gateGroup)
  }

  // Update visible chord terrain, beat grid/ruler, downbeat pillars, and Section Gate for this frame
  update({
    session,
    rawBeat,
    minVisibleBeat,
    maxVisibleBeat,
    slices,
    labels,
  }: {
    readonly session: GameSession
    readonly rawBeat: number
    readonly minVisibleBeat: number
    readonly maxVisibleBeat: number
    readonly slices: readonly SectionDrawSlice3D[]
    readonly labels: SpriteLabelPool
  }): void {
    const energy = session.getStats().energy
    const activeRun = session.getActiveRun()

    this.updateBeatGrid({ rawBeat, minVisibleBeat, maxVisibleBeat, energy, labels })
    this.updateChordTerrain({ slices, rawBeat, minVisibleBeat, maxVisibleBeat, energy, labels })
    this.updateSectionGate({ activeRun, rawBeat, minVisibleBeat, maxVisibleBeat, session, labels })
  }

  private updateBeatGrid({
    rawBeat,
    minVisibleBeat,
    maxVisibleBeat,
    energy,
    labels,
  }: {
    readonly rawBeat: number
    readonly minVisibleBeat: number
    readonly maxVisibleBeat: number
    readonly energy: number
    readonly labels: SpriteLabelPool
  }): void {
    const firstHalf = Math.floor(minVisibleBeat * 2)
    const lastHalf = Math.ceil(maxVisibleBeat * 2)
    this.pillarMaterial.opacity = 0.16 + energy * 0.14

    let usedPillars = 0
    let usedTicks = 0

    for (let half = firstHalf; half <= lastHalf; half += 1) {
      const beat = half / 2
      const x = beat - rawBeat
      const isWhole = half % 2 === 0
      const beatInBar = ((beat % 4) + 4) % 4
      const isDownbeat = isWhole && beatInBar === 0

      if (isDownbeat) {
        let pillar = this.pillarPool[usedPillars]
        if (!pillar) {
          pillar = new THREE.Mesh(this.pillarGeo, this.pillarMaterial)
          this.pillarPool.push(pillar)
          this.root.add(pillar)
        }
        pillar.position.set(x, 1.35, -TRACK_DEPTH * 0.48)
        pillar.visible = true
        usedPillars += 1
      }

      // Ground beat tick bar across the runway
      let tick = this.beatTickPool[usedTicks]
      if (!tick) {
        tick = new THREE.Mesh(this.tickGeo, this.wholeTickMaterial)
        this.beatTickPool.push(tick)
        this.root.add(tick)
      }
      tick.geometry = isWhole ? this.tickGeo : this.halfTickGeo
      tick.material = isDownbeat
        ? this.downbeatTickMaterial
        : isWhole
          ? this.wholeTickMaterial
          : this.halfTickMaterial
      tick.position.set(x, 0.018, isWhole ? 0 : TRACK_DEPTH * 0.25)
      tick.visible = true
      usedTicks += 1

      // Rhythmic count ruler ("1", "+", "2", "+", "3", "+", "4", "+") below track edge
      labels.place({
        spec: {
          text: formatBeatRulerLabel(beatInBar),
          color: isDownbeat ? '#7dd3fc' : isWhole ? '#cbd5e1' : '#94a3b8',
          fontSizePx: isDownbeat ? 30 : isWhole ? 24 : 20,
        },
        x,
        y: -0.44,
        z: TRACK_DEPTH * 0.56,
        worldHeight: isDownbeat ? 0.34 : isWhole ? 0.27 : 0.22,
        opacity: isDownbeat ? 0.95 : isWhole ? 0.78 : 0.58,
      })
    }

    for (let i = usedPillars; i < this.pillarPool.length; i += 1) {
      this.pillarPool[i].visible = false
    }
    for (let i = usedTicks; i < this.beatTickPool.length; i += 1) {
      this.beatTickPool[i].visible = false
    }
  }

  private updateChordTerrain({
    slices,
    rawBeat,
    minVisibleBeat,
    maxVisibleBeat,
    energy,
    labels,
  }: {
    readonly slices: readonly SectionDrawSlice3D[]
    readonly rawBeat: number
    readonly minVisibleBeat: number
    readonly maxVisibleBeat: number
    readonly energy: number
    readonly labels: SpriteLabelPool
  }): void {
    let usedChords = 0

    for (const slice of slices) {
      const alphaScale = slice.preview ? 0.55 : 1
      for (const chord of slice.section.chords) {
        const startBeat = slice.startBeat + chord.beat
        const endBeat = startBeat + chord.durationBeats
        if (endBeat < minVisibleBeat || startBeat > maxVisibleBeat) {
          continue
        }

        const x1 = startBeat - rawBeat
        const x2 = endBeat - rawBeat
        const span = Math.max(0.1, x2 - x1 - 0.08)
        const cx = (x1 + x2) * 0.5

        let pair = this.chordPool[usedChords]
        if (!pair) {
          const block = new THREE.Mesh(this.unitBox, this.materials.getToon({ color: '#1e293b' }))
          const trim = new THREE.Mesh(this.unitBox, this.materials.getToon({ color: '#38bdf8' }))
          this.root.add(block, trim)
          pair = { block, trim }
          this.chordPool.push(pair)
        }

        const bodyOpacity = Math.min(1, (0.28 + energy * 0.22 + slice.section.intensity * 0.05) * alphaScale)
        pair.block.material = this.materials.getToon({
          color: chord.color,
          opacity: bodyOpacity,
          transparent: true,
        })
        pair.block.scale.set(span, 0.34, TRACK_DEPTH * 0.96)
        pair.block.position.set(cx, -0.17, 0)
        pair.block.visible = true

        pair.trim.material = this.materials.getToon({
          color: chord.color,
          emissive: chord.color,
          emissiveIntensity: 0.35 + energy * 0.4,
          opacity: (0.65 + energy * 0.35) * alphaScale,
          transparent: true,
        })
        pair.trim.scale.set(span, 0.055, TRACK_DEPTH * 0.98)
        pair.trim.position.set(cx, -0.01, 0)
        pair.trim.visible = true
        usedChords += 1

        // Chord symbol label anchored near the start of each chord block
        labels.place({
          spec: {
            text: chord.symbol,
            color: chord.color,
            fontSizePx: 26,
          },
          x: x1 + 0.32,
          y: -0.22,
          z: TRACK_DEPTH * 0.56,
          worldHeight: 0.26,
          opacity: 0.8 * alphaScale,
        })
      }
    }

    for (let i = usedChords; i < this.chordPool.length; i += 1) {
      this.chordPool[i].block.visible = false
      this.chordPool[i].trim.visible = false
    }
  }

  private updateSectionGate({
    activeRun,
    rawBeat,
    minVisibleBeat,
    maxVisibleBeat,
    session,
    labels,
  }: {
    readonly activeRun: SectionRun
    readonly rawBeat: number
    readonly minVisibleBeat: number
    readonly maxVisibleBeat: number
    readonly session: GameSession
    readonly labels: SpriteLabelPool
  }): void {
    const gateBeat = activeRun.endBeat
    const showGate =
      !session.tracker.isSongCompleted() &&
      gateBeat >= minVisibleBeat - 1 &&
      gateBeat <= maxVisibleBeat + 1
    this.gateGroup.visible = showGate
    if (!showGate) {
      return
    }

    const gateX = gateBeat - rawBeat
    const requiredHits = Math.ceil(activeRun.totalExpected * activeRun.section.passThreshold)
    const passingNow = activeRun.hits >= requiredHits
    const gateColor = passingNow ? '#34d399' : '#fbbf24'
    const mat = this.materials.getToon({
      color: gateColor,
      emissive: gateColor,
      emissiveIntensity: 0.55,
    })

    this.gateLeftPost.material = mat
    this.gateRightPost.material = mat
    this.gateTopBeam.material = mat
    this.gateGroup.position.set(gateX, 0, 0)

    const gateLabel = passingNow
      ? `PASSING ✓ (${activeRun.hits}/${activeRun.totalExpected})`
      : `GATE · ${activeRun.hits}/${requiredHits} TO ADVANCE`
    labels.place({
      spec: {
        text: gateLabel,
        color: gateColor,
        bgColor: 'rgba(15, 23, 42, 0.86)',
        borderColor: gateColor,
        fontSizePx: 22,
        pill: true,
      },
      x: gateX,
      y: 2.68,
      z: 0,
      worldHeight: 0.34,
    })
  }

  dispose(): void {
    this.unitBox.dispose()
    this.pillarGeo.dispose()
    this.tickGeo.dispose()
    this.halfTickGeo.dispose()
    this.pillarMaterial.dispose()
    this.wholeTickMaterial.dispose()
    this.downbeatTickMaterial.dispose()
    this.halfTickMaterial.dispose()
    this.root.clear()
  }
}
