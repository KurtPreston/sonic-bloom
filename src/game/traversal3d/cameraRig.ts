import * as THREE from 'three'
import type { SongSection } from '../../music-core'
import { computeTraversalCamera } from '../traversal/encounters'

export type TraversalCameraPreset = 'side' | 'angled' | 'overhead'
export type TraversalProjectionMode = 'perspective' | 'orthographic'

export interface CameraRigPose {
  readonly position: THREE.Vector3
  readonly target: THREE.Vector3
  readonly fov: number
  readonly visibleBeatsWidth: number
  readonly heroOffsetX: number
  readonly bossLeadBeats: number
}

export interface StepCameraRigParams {
  readonly width: number
  readonly height: number
  readonly section: SongSection
  readonly preset: TraversalCameraPreset
  readonly projection?: TraversalProjectionMode
  readonly dtSec: number
}

// Compute the ideal 3D camera pose for a given viewport, song section zoom, and angle preset
export function computeCameraPresetPose({
  width,
  height,
  section,
  preset,
}: Omit<StepCameraRigParams, 'dtSec'>): CameraRigPose {
  const safeW = Math.max(1, width)
  const safeH = Math.max(1, height)
  const aspect = safeW / safeH
  const layout = computeTraversalCamera({ width: safeW, section })

  // World units = beats along X; place hero at x=0 and look ahead so hero sits at runnerX
  const visibleBeatsWidth = Math.max(6, safeW / Math.max(1, layout.pixelsPerBeat))
  const heroOffsetX = (safeW * 0.5 - layout.runnerX) / Math.max(1, layout.pixelsPerBeat)
  const visibleBeatsHeight = visibleBeatsWidth / aspect
  const targetY = visibleBeatsHeight * 0.22

  if (preset === 'overhead') {
    const fov = 36
    const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
    const dist = (visibleBeatsHeight * 0.54) / Math.tan(halfRad)
    return {
      position: new THREE.Vector3(heroOffsetX - 0.6, dist * 0.94, dist * 0.34),
      target: new THREE.Vector3(heroOffsetX, 0.3, 0),
      fov,
      visibleBeatsWidth,
      heroOffsetX,
      bossLeadBeats: layout.bossLeadBeats,
    }
  } else if (preset === 'angled') {
    const fov = 30
    const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
    const dist = (visibleBeatsHeight * 0.54) / Math.tan(halfRad)
    return {
      position: new THREE.Vector3(heroOffsetX - dist * 0.22, targetY + dist * 0.34, dist * 0.92),
      target: new THREE.Vector3(heroOffsetX + 0.35, targetY * 0.72, 0),
      fov,
      visibleBeatsWidth,
      heroOffsetX,
      bossLeadBeats: layout.bossLeadBeats,
    }
  }

  // Default 'side' preset: narrow FOV matches flat 2D side-scroller framing while staying 3D-ready
  const fov = 22
  const halfRad = THREE.MathUtils.degToRad(fov * 0.5)
  const dist = (visibleBeatsHeight * 0.5) / Math.tan(halfRad)
  return {
    position: new THREE.Vector3(heroOffsetX, targetY, dist),
    target: new THREE.Vector3(heroOffsetX, targetY, 0),
    fov,
    visibleBeatsWidth,
    heroOffsetX,
    bossLeadBeats: layout.bossLeadBeats,
  }
}

// Smoothly damped camera rig supporting perspective and orthographic (isometric) projection
export class TraversalCameraRig {
  readonly camera: THREE.PerspectiveCamera
  readonly orthoCamera: THREE.OrthographicCamera
  private activeCamera: THREE.Camera
  private readonly currentPos = new THREE.Vector3()
  private readonly currentTarget = new THREE.Vector3()
  private currentFov = 22
  private initialized = false
  private lastAspect = 1
  private lastOrthoHalfW = 0
  private currentBossLeadBeats = 4
  private currentVisibleBeatsWidth = 10
  private currentHeroOffsetX = 2.5

  constructor() {
    this.camera = new THREE.PerspectiveCamera(22, 16 / 9, 0.5, 220)
    this.orthoCamera = new THREE.OrthographicCamera(-5, 5, 3, -3, -80, 240)
    this.activeCamera = this.camera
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
    projection = 'perspective',
    dtSec,
  }: StepCameraRigParams): {
    readonly visibleBeatsWidth: number
    readonly heroOffsetX: number
    readonly bossLeadBeats: number
  } {
    const aspect = Math.max(0.25, width / Math.max(1, height))
    const desired = computeCameraPresetPose({ width, height, section, preset })

    if (!this.initialized) {
      this.currentPos.copy(desired.position)
      this.currentTarget.copy(desired.target)
      this.currentFov = desired.fov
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

    // Keep orthographic frustum matched to the visible beat span so switching projections feels seamless
    const orthoHalfW = this.currentVisibleBeatsWidth * 0.52
    if (
      Math.abs(aspect - this.lastAspect) > 0.0005 ||
      Math.abs(orthoHalfW - this.lastOrthoHalfW) > 0.005
    ) {
      const orthoHalfH = orthoHalfW / aspect
      this.orthoCamera.left = -orthoHalfW
      this.orthoCamera.right = orthoHalfW
      this.orthoCamera.top = orthoHalfH
      this.orthoCamera.bottom = -orthoHalfH
      this.orthoCamera.updateProjectionMatrix()
      this.lastOrthoHalfW = orthoHalfW
    }

    this.lastAspect = aspect

    this.camera.position.copy(this.currentPos)
    this.camera.lookAt(this.currentTarget)
    this.orthoCamera.position.copy(this.currentPos)
    this.orthoCamera.lookAt(this.currentTarget)
    this.activeCamera = projection === 'orthographic' ? this.orthoCamera : this.camera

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
