import * as THREE from 'three'
import type { GameSession } from '../gameSession'
import { BossRig3D } from './bossRig3d'
import {
  TraversalCameraRig,
  type TraversalCameraPreset,
  type TraversalProjectionMode,
} from './cameraRig'
import { CelMaterialCache } from './celMaterial'
import { WebGLStageEngine } from './engine'
import { Hero3D } from './hero3d'
import { TraversalObstacles3D } from './obstacles3d'
import { SpriteLabelPool } from './spriteLabels'
import { TraversalWorld3D, type SectionDrawSlice3D } from './world3d'

export interface RenderTraversal3DParams {
  readonly session: GameSession
  readonly rawBeat: number
  readonly dtSec: number
  readonly cameraPreset: TraversalCameraPreset
  readonly projection?: TraversalProjectionMode
  readonly customSynthEnergy?: number
}

// Top-level Three.js scene coordinator for cel-shaded 3D Traversal mode
export class TraversalStage3D {
  private readonly engine: WebGLStageEngine
  private readonly scene = new THREE.Scene()
  private readonly materials = new CelMaterialCache()
  private readonly cameraRig = new TraversalCameraRig()
  private readonly labels: SpriteLabelPool
  private readonly world: TraversalWorld3D
  private readonly obstacles: TraversalObstacles3D
  private readonly bossRig: BossRig3D
  private readonly hero: Hero3D
  private readonly skyColor = new THREE.Color('#090f20')
  private readonly keyLight: THREE.DirectionalLight
  private readonly hemiLight: THREE.HemisphereLight

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new WebGLStageEngine(canvas)
    this.scene.background = this.skyColor

    // Crisp cel-shading light rig: strong directional key + cool sky / warm ground bounce
    this.hemiLight = new THREE.HemisphereLight('#a5d8ff', '#1e1b4b', 0.95)
    this.scene.add(this.hemiLight)

    this.keyLight = new THREE.DirectionalLight('#fff8eb', 1.45)
    this.keyLight.position.set(5, 11, 8)
    this.scene.add(this.keyLight)

    this.labels = new SpriteLabelPool(this.scene)
    this.world = new TraversalWorld3D(this.scene, this.materials)
    this.obstacles = new TraversalObstacles3D(this.scene, this.materials)
    this.bossRig = new BossRig3D(this.scene, this.materials)
    this.hero = new Hero3D(this.scene, this.materials)
  }

  // Step camera rig, update 3D world & hero from GameSession, and render one WebGL frame
  render({
    session,
    rawBeat,
    dtSec,
    cameraPreset,
    projection = 'perspective',
    customSynthEnergy = 0,
  }: RenderTraversal3DParams): void {
    const { width, height } = this.engine.getSize()
    const activeRun = session.getActiveRun()
    const prevRun = session.getPreviousRun()
    const projectedNext = session.getProjectedNextSection()
    const stats = session.getStats()
    const energy = Math.min(1, stats.energy + customSynthEnergy * 0.35)
    const intensity = activeRun.section.intensity

    // Shift sky backdrop warmer and brighter with performance energy and song crescendo tier
    const r = (10 + energy * 18 + intensity * 8) / 255
    const g = (14 + energy * 16 + intensity * 7) / 255
    const b = (28 + energy * 28 + intensity * 12) / 255
    this.skyColor.setRGB(r, g, b)
    this.keyLight.intensity = 1.35 + energy * 0.35

    // Auto-tilt into a cinematic 3/4 angle during boss entrance or victory cruise when in Side view
    let effectivePreset = cameraPreset
    if (cameraPreset === 'side') {
      const isBossEntrance =
        Boolean(activeRun.section.boss) &&
        activeRun.attemptNumber === 1 &&
        rawBeat >= activeRun.startBeat &&
        rawBeat < activeRun.startBeat + 2.5
      const isVictoryCruise =
        session.bossDefeatedAgeSec !== null || session.tracker.isSongCompleted()
      if (isBossEntrance || isVictoryCruise) {
        effectivePreset = 'angled'
      }
    }

    const cam = this.cameraRig.step({
      width,
      height,
      section: activeRun.section,
      preset: effectivePreset,
      projection,
      dtSec,
    })

    const halfSpan = cam.visibleBeatsWidth * 0.65 + 2.5
    const minVisibleBeat = rawBeat + cam.heroOffsetX - halfSpan
    const maxVisibleBeat = rawBeat + cam.heroOffsetX + halfSpan
    const visibleRightEdgeX = cam.heroOffsetX + cam.visibleBeatsWidth * 0.52

    const slices: SectionDrawSlice3D[] = []
    if (prevRun && prevRun.endBeat >= minVisibleBeat) {
      slices.push({
        runId: prevRun.runId,
        section: prevRun.section,
        startBeat: prevRun.startBeat,
        preview: false,
      })
    }
    slices.push({
      runId: activeRun.runId,
      section: activeRun.section,
      startBeat: activeRun.startBeat,
      preview: false,
    })
    if (activeRun.endBeat <= maxVisibleBeat) {
      slices.push({
        runId: null,
        section: projectedNext,
        startBeat: activeRun.endBeat,
        preview: true,
      })
    }

    this.labels.beginFrame()
    this.world.update({
      session,
      rawBeat,
      minVisibleBeat,
      maxVisibleBeat,
      slices,
      labels: this.labels,
    })

    const cloudOrigin = this.bossRig.update({
      session,
      rawBeat,
      visibleRightEdgeX,
      leadBeats: cam.bossLeadBeats,
      labels: this.labels,
    })

    this.obstacles.update({
      session,
      rawBeat,
      minVisibleBeat,
      maxVisibleBeat,
      cloudOrigin,
      labels: this.labels,
    })

    const heroCenterY = this.hero.update({
      hero: session.hero,
      bpm: session.transport.getBpm(),
    })

    // Floating judgment callouts above the bunny hero
    for (const callout of session.callouts) {
      const t = Math.min(1, callout.ageSec / callout.durationSec)
      this.labels.place({
        spec: {
          text: callout.text,
          color: callout.color,
          fontSizePx: 26,
        },
        x: 0,
        y: heroCenterY + 0.55 + t * 0.48,
        z: 0.35,
        worldHeight: 0.3,
        opacity: Math.max(0, 1 - t),
      })
    }

    this.labels.endFrame()
    this.engine.render(this.scene, this.cameraRig.getActiveCamera())
  }

  dispose(): void {
    this.world.dispose()
    this.obstacles.dispose()
    this.bossRig.dispose()
    this.hero.dispose()
    this.labels.dispose()
    this.materials.dispose()
    this.engine.dispose()
  }
}
