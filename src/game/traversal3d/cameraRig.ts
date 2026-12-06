import * as THREE from 'three'
import type { SongSection } from '../../music-core'
import { computeTraversalCamera } from '../traversal/encounters'

export type TraversalCameraPreset = 'side' | 'angled' | 'overhead'

export interface CameraRigPose {
  readonly position: THREE.Vector3
  readonly target: THREE.Vector3
  readonly fov: number
  readonly visibleBeatsWidth: number
  readonly heroOffsetX: number
  readonly bossLeadBeats: number
  readonly orthoHalfHeight: number
}

export interface StepCameraRigParams {
  readonly width: number
  readonly height: number
  readonly section: SongSection
  readonly preset: TraversalCameraPreset
  /** 0 = pure orthographic (isometric), 1 = full natural perspective. Defaults to 0. */
  readonly perspective?: number
  readonly dtSec: number
}

const CAMERA_ZOOM_OUT = 1.22
const MIN_VISIBLE_HEIGHT = 5.4

// Compute the ideal 3D camera pose for a given viewport, song section zoom, preset, and perspective amount
export function computeCameraPresetPose({
  width,
  height,
  section,
  preset,
  perspective = 0,
}: Omit<StepCameraRigParams, 'dtSec'>): CameraRigPose {
  const safeW = Math.max(1, width)
  const safeH = Math.max(1, height)
  const aspect = safeW / safeH
  const layout = computeTraversalCamera({ width: safeW, section })
  const clampedPersp = THREE.MathUtils.clamp(perspective, 0, 1)

  // Zoom out slightly and guarantee enough vertical headroom so clouds stay well below the top HUD
  const baseVisibleWidth =
    Math.max(6, safeW / Math.max(1, layout.pixelsPerBeat)) * CAMERA_ZOOM_OUT
  const visibleBeatsHeight = Math.max(MIN_VISIBLE_HEIGHT, baseVisibleWidth / aspect)
  const visibleBeatsWidth = visibleBeatsHeight * aspect
  const runnerFrac = layout.runnerX / safeW
  const heroOffsetX = (0.5 - runnerFrac) * visibleBeatsWidth
  const targetY = visibleBeatsHeight * 0.27

  // Map 0..1 perspective onto a telephoto-to-wide FOV range; at 0, use reference distance for orthographic view direction
  const minFov = 4
  if (preset === 'overhead') {
    const fov = clampedPersp <= 0.001 ? 24 : THREE.MathUtils.lerp(minFov, 52, clampedPersp)
    const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
    const orthoHalfHeight = visibleBeatsHeight * 0.54
    const dist = orthoHalfHeight / Math.tan(halfRad)
    return {
      position: new THREE.Vector3(heroOffsetX - 0.6, dist * 0.94, dist * 0.34),
      target: new THREE.Vector3(heroOffsetX, 0.3, 0),
      fov,
      visibleBeatsWidth,
      heroOffsetX,
      bossLeadBeats: layout.bossLeadBeats,
      orthoHalfHeight,
    }
  } else if (preset === 'angled') {
    const fov = clampedPersp <= 0.001 ? 24 : THREE.MathUtils.lerp(minFov, 48, clampedPersp)
    const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
    const orthoHalfHeight = visibleBeatsHeight * 0.54
    const dist = orthoHalfHeight / Math.tan(halfRad)
    return {
      position: new THREE.Vector3(heroOffsetX - dist * 0.22, targetY + dist * 0.34, dist * 0.92),
      target: new THREE.Vector3(heroOffsetX + 0.35, targetY * 0.72, 0),
      fov,
      visibleBeatsWidth,
      heroOffsetX,
      bossLeadBeats: layout.bossLeadBeats,
      orthoHalfHeight,
    }
  }

  // Default 'side' preset: dolly-zooms smoothly from flat orthographic to natural perspective
  const fov = clampedPersp <= 0.001 ? 22 : THREE.MathUtils.lerp(minFov, 44, clampedPersp)
  const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
  const orthoHalfHeight = visibleBeatsHeight * 0.5
  const dist = orthoHalfHeight / Math.tan(halfRad)
  return {
    position: new THREE.Vector3(heroOffsetX, targetY, dist),
    target: new THREE.Vector3(heroOffsetX, targetY, 0),
    fov,
    visibleBeatsWidth,
    heroOffsetX,
    bossLeadBeats: layout.bossLeadBeats,
    orthoHalfHeight,
  }
}

// Smoothly damped camera rig supporting a continuous orthographic-to-perspective spectrum
export class TraversalCameraRig {
  readonly camera: THREE.PerspectiveCamera
  readonly orthoCamera: THREE.OrthographicCamera
  private activeCamera: THREE.Camera
  private readonly currentPos = new THREE.Vector3()
  private readonly currentTarget = new THREE.Vector3()
  private currentFov = 22
  private currentOrthoHalfH = 3
  private initialized = false
  private lastAspect = 1
  private lastOrthoHalfH = 0
  private currentBossLeadBeats = 4
  private currentVisibleBeatsWidth = 10
  private currentHeroOffsetX = 2.5

  constructor() {
    this.camera = new THREE.PerspectiveCamera(22, 16 / 9, 0.5, 420)
    this.orthoCamera = new THREE.OrthographicCamera(-5, 5, 3, -3, -120, 320)
    this.activeCamera = this.orthoCamera
  }

  getActiveCamera(): THREE.Camera {
    return this.activeCamera
  }

  // Advance camera interpolation and update projection/view matrices
  step({
    width,
    height,
    section,
    preset,
    perspective = 0,
    dtSec,
  }: StepCameraRigParams): {
    readonly visibleBeatsWidth: number
    readonly heroOffsetX: number
    readonly bossLeadBeats: number
  } {
    const aspect = Math.max(0.25, width / Math.max(1, height))
    const clampedPersp = THREE.MathUtils.clamp(perspective, 0, 1)
    const useOrtho = clampedPersp <= 0.001
    const desired = computeCameraPresetPose({
      width,
      height,
      section,
      preset,
      perspective: clampedPersp,
    })

    if (!this.initialized) {
      this.currentPos.copy(desired.position)
      this.currentTarget.copy(desired.target)
      this.currentFov = desired.fov
      this.currentOrthoHalfH = desired.orthoHalfHeight
      this.currentBossLeadBeats = desired.bossLeadBeats
      this.currentVisibleBeatsWidth = desired.visibleBeatsWidth
      this.currentHeroOffsetX = desired.heroOffsetX
      this.initialized = true
    } else {
      const clampedDt = Math.min(0.1, Math.max(0, dtSec))
      const blend = 1 - Math.exp(-clampedDt * 5.0)
      this.currentPos.lerp(desired.position, blend)
      this.currentTarget.lerp(desired.target, blend)
      this.currentFov += (desired.fov - this.currentFov) * blend
      this.currentOrthoHalfH += (desired.orthoHalfHeight - this.currentOrthoHalfH) * blend
      this.currentBossLeadBeats += (desired.bossLeadBeats - this.currentBossLeadBeats) * blend
      this.currentVisibleBeatsWidth +=
        (desired.visibleBeatsWidth - this.currentVisibleBeatsWidth) * blend
      this.currentHeroOffsetX += (desired.heroOffsetX - this.currentHeroOffsetX) * blend
    }

    // Update perspective projection matrix only when aspect or FOV meaningfully changes
    if (
      Math.abs(aspect - this.lastAspect) > 0.0005 ||
      Math.abs(this.camera.fov - this.currentFov) > 0.01
    ) {
      this.camera.aspect = aspect
      this.camera.fov = this.currentFov
      this.camera.updateProjectionMatrix()
    }

    // Keep orthographic frustum matched to the dolly-zoom plane height so 0% -> 1% has no zoom jump
    if (
      Math.abs(aspect - this.lastAspect) > 0.0005 ||
      Math.abs(this.currentOrthoHalfH - this.lastOrthoHalfH) > 0.005
    ) {
      const orthoHalfH = this.currentOrthoHalfH
      const orthoHalfW = orthoHalfH * aspect
      this.orthoCamera.left = -orthoHalfW
      this.orthoCamera.right = orthoHalfW
      this.orthoCamera.top = orthoHalfH
      this.orthoCamera.bottom = -orthoHalfH
      this.orthoCamera.updateProjectionMatrix()
      this.lastOrthoHalfH = orthoHalfH
    }

    this.lastAspect = aspect

    this.camera.position.copy(this.currentPos)
    this.camera.lookAt(this.currentTarget)
    this.orthoCamera.position.copy(this.currentPos)
    this.orthoCamera.lookAt(this.currentTarget)
    this.activeCamera = useOrtho ? this.orthoCamera : this.camera

    return {
      visibleBeatsWidth: this.currentVisibleBeatsWidth,
      heroOffsetX: this.currentHeroOffsetX,
      bossLeadBeats: this.currentBossLeadBeats,
    }
  }

  reset(): void {
    this.initialized = false
  }
}
