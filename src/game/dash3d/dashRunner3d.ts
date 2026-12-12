import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { DashSession } from '../dash'
import { CelMaterialCache, createCelMesh } from '../traversal3d/celMaterial'
import { STORYBOOK_INK } from '../traversal3d/inkCelMaterial'
import { Wamdag3D } from '../traversal3d/wamdag3d'

// Mint Runner Wamdag with Dash drum props: kick arc, drumstick smash, and 3D construction hard hat
export class DashRunner3D {
  private readonly root = new THREE.Group()
  private readonly bodyRig = new THREE.Group()
  private readonly wamdag = new Wamdag3D()

  private readonly kickArcMesh: THREE.Mesh
  private readonly drumstickGroup = new THREE.Group()
  private readonly hardHatGroup = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.root.name = 'dash-runner-wamdag'
    parent.add(this.root)
    this.root.add(this.bodyRig)

    const outline = materials.getOutline(STORYBOOK_INK)

    // Face +X down the Dash course with a gentle 3/4 turn toward the camera
    this.wamdag.group.rotation.y = Math.PI / 2 - 0.24
    this.bodyRig.add(this.wamdag.group)

    // Kick impact crescent ring (orange kick accent)
    const kickColor = DRUM_VOICE_BY_ID.kick.color
    const kickGeo = new THREE.TorusGeometry(0.28, 0.045, 8, 16, Math.PI * 0.9)
    this.geometries.push(kickGeo)
    this.kickArcMesh = new THREE.Mesh(
      kickGeo,
      materials.getToon({
        color: kickColor,
        emissive: kickColor,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.85,
      }),
    )
    this.kickArcMesh.rotation.z = -Math.PI * 0.45
    this.kickArcMesh.position.set(0.45, 0.24, 0.05)
    this.kickArcMesh.visible = false
    this.bodyRig.add(this.kickArcMesh)

    // Snare drumstick smash prop (wooden shaft + bright snare-colored tip)
    const snareColor = DRUM_VOICE_BY_ID.snare.color
    const stickGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.72, 10)
    stickGeo.rotateZ(-Math.PI / 2)
    const tipGeo = new THREE.SphereGeometry(0.06, 12, 10)
    this.geometries.push(stickGeo, tipGeo)

    const shaft = createCelMesh({
      geometry: stickGeo,
      material: materials.getToon({ color: '#e7c28e' }),
      outlineMaterial: outline,
    })
    shaft.position.set(0.36, 0, 0)

    const tip = createCelMesh({
      geometry: tipGeo,
      material: materials.getToon({
        color: snareColor,
        emissive: snareColor,
        emissiveIntensity: 0.35,
      }),
      outlineMaterial: outline,
    })
    tip.position.set(0.74, 0, 0)

    this.drumstickGroup.add(shaft, tip)
    this.drumstickGroup.position.set(0.18, 0.42, 0.22)
    this.drumstickGroup.visible = false
    this.bodyRig.add(this.drumstickGroup)

    // 3D yellow construction hard hat (dome + brim + top ridge) for blocking falling nuisances
    const hatColor = '#facc15'
    const domeGeo = new THREE.SphereGeometry(0.245, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)
    const brimGeo = new THREE.CylinderGeometry(0.285, 0.3, 0.032, 20)
    const ridgeGeo = new THREE.BoxGeometry(0.32, 0.065, 0.075)
    this.geometries.push(domeGeo, brimGeo, ridgeGeo)

    const hatMat = materials.getToon({
      color: hatColor,
      emissive: '#eab308',
      emissiveIntensity: 0.22,
    })
    const dome = createCelMesh({
      geometry: domeGeo,
      material: hatMat,
      outlineMaterial: outline,
      outlineScale: 1.04,
    })
    const brim = createCelMesh({
      geometry: brimGeo,
      material: hatMat,
      outlineMaterial: outline,
      outlineScale: 1.03,
    })
    brim.position.set(0.04, 0.01, 0)

    const ridge = createCelMesh({
      geometry: ridgeGeo,
      material: materials.getToon({ color: '#fef08a' }),
      outlineMaterial: outline,
      outlineScale: 1.05,
    })
    ridge.position.set(0, 0.22, 0)

    this.hardHatGroup.add(dome, brim, ridge)
    this.hardHatGroup.position.set(0.03, 0.72, 0)
    this.hardHatGroup.visible = false
    this.bodyRig.add(this.hardHatGroup)
  }

  // Update Runner position, Wamdag skeleton pose, and drum action props for this frame
  update({ session, runnerY }: { readonly session: DashSession; readonly runnerY: number }): void {
    const bpm = session.getSnapshot().bpm
    const stride = Math.sin(session.clockSec * (bpm / 60) * Math.PI * 2)

    const kickP = session.actionProgress('kick')
    const smashP = session.actionProgress('smash')
    const hatP = session.actionProgress('hardhat')
    const springP = session.actionProgress('spring')
    const flub = session.flubProgress()

    // Base position at X = 0 (camera tracks Runner at X = 0), Y = runnerY
    let offsetY = 0
    let tiltZ = 0
    if (springP !== null) {
      const pop = Math.sin(springP * Math.PI)
      offsetY += pop * 0.14
    }
    if (flub !== null) {
      const shake = Math.sin(flub.progress * Math.PI * 5) * (1 - flub.progress)
      tiltZ = 0.28 * Math.sin(flub.progress * Math.PI) + shake * 0.12
      offsetY -= Math.sin(flub.progress * Math.PI) * 0.18
    }

    this.root.position.set(0, runnerY + offsetY, 0)
    this.bodyRig.rotation.z = tiltZ

    // Update Wamdag rig
    this.wamdag.update({
      stride,
      jumpProgress: springP,
      punchProgress: smashP,
      umbrellaActive: false,
      wince: flub !== null,
      kickProgress: kickP,
    })

    // Kick impact arc
    if (kickP !== null) {
      const burst = Math.sin(kickP * Math.PI)
      this.kickArcMesh.visible = true
      this.kickArcMesh.position.x = 0.36 + burst * 0.24
      this.kickArcMesh.scale.setScalar(0.75 + burst * 0.5)
    } else {
      this.kickArcMesh.visible = false
    }

    // Drumstick smash swing
    if (smashP !== null) {
      this.drumstickGroup.visible = true
      const swing = Math.sin(smashP * Math.PI)
      this.drumstickGroup.rotation.z = 0.9 - swing * 1.45
    } else {
      this.drumstickGroup.visible = false
    }

    // 3D Hard Hat pop onto head on hi-hat
    if (hatP !== null) {
      this.hardHatGroup.visible = true
      const drop = Math.max(0, 1 - hatP * 4)
      this.hardHatGroup.position.y = 0.72 + drop * 0.28
      const scale = 1 + Math.sin(hatP * Math.PI) * 0.08
      this.hardHatGroup.scale.setScalar(scale)
    } else {
      this.hardHatGroup.visible = false
    }
  }

  dispose(): void {
    this.wamdag.dispose()
    for (const geo of this.geometries) {
      geo.dispose()
    }
  }
}
