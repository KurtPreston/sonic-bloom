import * as THREE from 'three'
import type { DashSession } from '../dash'
import type { TraversalCameraPreset } from '../traversal3d/cameraRig'
import { CelMaterialCache } from '../traversal3d/celMaterial'
import { WebGLStageEngine } from '../traversal3d/engine'
import { SpriteLabelPool } from '../traversal3d/spriteLabels'
import { DashBuilder3D } from './dashBuilder3d'
import { DashRunner3D } from './dashRunner3d'
import { DashWorld3D } from './dashWorld3d'

export interface RenderDash3DParams {
  readonly session: DashSession
  readonly dtSec: number
  readonly cameraPreset: TraversalCameraPreset
  readonly cameraPerspective?: number
}

// Top-level Three.js coordinator for cel-shaded 3D Dash co-op mode
export class DashStage3D {
  private readonly engine: WebGLStageEngine
  private readonly scene = new THREE.Scene()
  private readonly materials = new CelMaterialCache()
  private readonly labels: SpriteLabelPool
  private readonly world: DashWorld3D
  private readonly runner: DashRunner3D
  private readonly builder: DashBuilder3D

  private readonly perspectiveCamera = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 120)
  private readonly orthoCamera = new THREE.OrthographicCamera(-6, 6, 3.5, -3.5, 0.1, 120)
  private readonly skyColor = new THREE.Color('#0c1226')
  private smoothedTargetY = 2.0

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new WebGLStageEngine(canvas)
    this.scene.background = this.skyColor

    // Storybook cel-shading light rig matching TraversalStage3D
    const hemiLight = new THREE.HemisphereLight('#bae6fd', '#1e1b4b', 0.98)
    this.scene.add(hemiLight)

    const keyLight = new THREE.DirectionalLight('#fff8eb', 1.45)
    keyLight.position.set(5, 11, 8)
    this.scene.add(keyLight)

    this.labels = new SpriteLabelPool(this.scene)
    this.world = new DashWorld3D(this.scene, this.materials)
    this.runner = new DashRunner3D(this.scene, this.materials)
    this.builder = new DashBuilder3D(this.scene, this.materials)
  }

  // Update 3D Dash world, Runner Wamdag, Builder Wamdag, camera, and render one frame
  render({
    session,
    dtSec,
    cameraPreset,
    cameraPerspective = 0,
  }: RenderDash3DParams): void {
    const { width, height } = this.engine.getSize()
    const aspect = Math.max(0.5, width / Math.max(1, height))
    const localBeat = session.getLocalBeat()
    const runnerY = session.getRunnerY(localBeat)
    const flub = session.flubProgress()

    // Subtle crimson sky tint on flub for crisp visual feedback
    if (flub) {
      const flash = Math.sin(flub.progress * Math.PI) * 0.35
      this.skyColor.setRGB(0.05 + flash, 0.07, 0.15)
    } else {
      this.skyColor.setRGB(0.05, 0.08, 0.16)
    }

    // Smoothly track Runner vertical elevation while keeping lookahead ahead on +X
    const targetY = THREE.MathUtils.clamp(runnerY + 0.3, 1.4, 3.2)
    this.smoothedTargetY = THREE.MathUtils.lerp(
      this.smoothedTargetY,
      targetY,
      Math.min(1, dtSec * 6),
    )

    const lookX = 2.4
    const halfHeight = 3.1
    const clampedPersp = THREE.MathUtils.clamp(cameraPerspective, 0, 1)

    // Punchy damped camera shake on obstacle collision
    let shakeX = 0
    let shakeY = 0
    if (flub && flub.progress < 0.7) {
      const amp = (1 - flub.progress / 0.7) * 0.22
      shakeX = Math.sin(flub.progress * Math.PI * 11) * amp
      shakeY = Math.cos(flub.progress * Math.PI * 9) * amp * 0.75
    }

    let camOffsetX = 0
    let camOffsetY = 0.2
    let camDistZ = 14
    if (cameraPreset === 'angled') {
      camOffsetX = -2.4
      camOffsetY = 2.6
      camDistZ = 13.5
    } else if (cameraPreset === 'overhead') {
      camOffsetX = -0.6
      camOffsetY = 9.5
      camDistZ = 5.5
    }

    const activeCamera: THREE.Camera =
      clampedPersp <= 0.001 ? this.orthoCamera : this.perspectiveCamera

    if (clampedPersp <= 0.001) {
      this.orthoCamera.left = -halfHeight * aspect
      this.orthoCamera.right = halfHeight * aspect
      this.orthoCamera.top = halfHeight
      this.orthoCamera.bottom = -halfHeight
      this.orthoCamera.position.set(
        lookX + camOffsetX + shakeX,
        this.smoothedTargetY + camOffsetY + shakeY,
        camDistZ,
      )
      this.orthoCamera.lookAt(lookX + shakeX * 0.5, this.smoothedTargetY + shakeY * 0.5, 0)
      this.orthoCamera.updateProjectionMatrix()
    } else {
      const fov = THREE.MathUtils.lerp(18, 42, clampedPersp)
      const dist = halfHeight / Math.tan(THREE.MathUtils.degToRad(fov * 0.5))
      this.perspectiveCamera.fov = fov
      this.perspectiveCamera.aspect = aspect
      this.perspectiveCamera.position.set(
        lookX + camOffsetX * (dist / 14) + shakeX,
        this.smoothedTargetY + camOffsetY * (dist / 14) + shakeY,
        dist,
      )
      this.perspectiveCamera.lookAt(lookX + shakeX * 0.5, this.smoothedTargetY + shakeY * 0.5, 0)
      this.perspectiveCamera.updateProjectionMatrix()
    }

    this.labels.beginFrame()
    this.world.update({ session, localBeat, labels: this.labels })
    this.runner.update({ session, runnerY, labels: this.labels })
    this.builder.update({ session, localBeat, dtSec })
    this.labels.endFrame()

    this.engine.render(this.scene, activeCamera)
  }

  dispose(): void {
    this.world.dispose()
    this.runner.dispose()
    this.builder.dispose()
    this.labels.dispose()
    this.materials.dispose()
    this.engine.dispose()
  }
}
