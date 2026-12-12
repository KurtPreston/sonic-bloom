import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { DashFlubKind, DashSession } from '../dash'
import { CelMaterialCache, createCelMesh } from '../traversal3d/celMaterial'
import { STORYBOOK_INK } from '../traversal3d/inkCelMaterial'
import type { SpriteLabelPool } from '../traversal3d/spriteLabels'
import { Wamdag3D } from '../traversal3d/wamdag3d'

// Build a jagged 8-point comic starburst shape for cartoon slam markers
function createStarburstGeometry(outerR: number, innerR: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  const points = 8
  for (let i = 0; i < points * 2; i += 1) {
    const angle = (i / (points * 2)) * Math.PI * 2
    const radius = i % 2 === 0 ? outerR : innerR
    const x = Math.cos(angle) * radius
    const y = Math.sin(angle) * radius
    if (i === 0) {
      shape.moveTo(x, y)
    } else {
      shape.lineTo(x, y)
    }
  }
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: false,
  })
}

// Comic onomatopoeia callout for each obstacle collision kind
function flubCalloutText(kind: DashFlubKind): string {
  if (kind === 'head-bonk') {
    return 'BONK!'
  } else if (kind === 'nasty-bonk') {
    return 'POW!'
  } else if (kind === 'missed-jump' || kind === 'missed-outline') {
    return 'OOF!'
  }
  return 'WHAM!'
}

// Mint Runner Wamdag with Dash drum props: kick arc, drumstick smash, hard hat, and cartoon slam markers
export class DashRunner3D {
  private readonly root = new THREE.Group()
  private readonly bodyRig = new THREE.Group()
  private readonly wamdag = new Wamdag3D()

  private readonly kickArcMesh: THREE.Mesh
  private readonly swipeArcMesh: THREE.Mesh
  private readonly drumstickGroup = new THREE.Group()
  private readonly hardHatGroup = new THREE.Group()
  private readonly slamBurstGroup = new THREE.Group()
  private readonly strikeSparkGroup = new THREE.Group()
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
    this.drumstickGroup.position.set(0.14, 0.44, 0.24)
    this.drumstickGroup.visible = false
    this.bodyRig.add(this.drumstickGroup)

    // Short curved snare side-swipe motion trail tilted slightly toward camera
    const swipeArcGeo = new THREE.TorusGeometry(0.62, 0.032, 8, 16, Math.PI * 0.34)
    swipeArcGeo.rotateX(Math.PI / 2 - 0.42)
    this.geometries.push(swipeArcGeo)
    this.swipeArcMesh = new THREE.Mesh(
      swipeArcGeo,
      materials.getToon({
        color: snareColor,
        emissive: snareColor,
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.85,
      }),
    )
    this.swipeArcMesh.position.set(0.22, 0.44, 0.14)
    this.swipeArcMesh.rotation.z = 0.12
    this.swipeArcMesh.visible = false
    this.bodyRig.add(this.swipeArcMesh)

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

    // Cartoon red/gold starburst + impact rays for obstacle collisions
    const outerStarGeo = createStarburstGeometry(0.46, 0.2)
    const innerStarGeo = createStarburstGeometry(0.28, 0.12)
    const rayGeo = new THREE.BoxGeometry(0.26, 0.055, 0.055)
    this.geometries.push(outerStarGeo, innerStarGeo, rayGeo)

    const outerStar = createCelMesh({
      geometry: outerStarGeo,
      material: materials.getToon({
        color: '#ef4444',
        emissive: '#dc2626',
        emissiveIntensity: 0.45,
      }),
      outlineMaterial: outline,
      outlineScale: 1.06,
    })
    const innerStar = createCelMesh({
      geometry: innerStarGeo,
      material: materials.getToon({
        color: '#fde047',
        emissive: '#facc15',
        emissiveIntensity: 0.55,
      }),
      outlineMaterial: outline,
      outlineScale: 1.05,
    })
    innerStar.position.z = 0.04
    innerStar.rotation.z = Math.PI / 8

    this.slamBurstGroup.add(outerStar, innerStar)
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
      const ray = createCelMesh({
        geometry: rayGeo,
        material: materials.getToon({
          color: '#fef08a',
          emissive: '#facc15',
          emissiveIntensity: 0.5,
        }),
        outlineMaterial: outline,
      })
      ray.position.set(Math.cos(angle) * 0.54, Math.sin(angle) * 0.54, 0.03)
      ray.rotation.z = angle
      this.slamBurstGroup.add(ray)
    }
    this.slamBurstGroup.visible = false
    this.root.add(this.slamBurstGroup)

    // Crisp gold/cyan comic hit-spark when cleanly clearing an obstacle (kick, smash, hard hat)
    const sparkStarGeo = createStarburstGeometry(0.3, 0.12)
    this.geometries.push(sparkStarGeo)
    const sparkMesh = createCelMesh({
      geometry: sparkStarGeo,
      material: materials.getToon({
        color: '#fef08a',
        emissive: '#38bdf8',
        emissiveIntensity: 0.55,
      }),
      outlineMaterial: outline,
      outlineScale: 1.06,
    })
    this.strikeSparkGroup.add(sparkMesh)
    this.strikeSparkGroup.visible = false
    this.root.add(this.strikeSparkGroup)
  }

  // Update Runner position, Wamdag skeleton pose, drum action props, and cartoon slam markers
  update({
    session,
    runnerY,
    labels,
  }: {
    readonly session: DashSession
    readonly runnerY: number
    readonly labels: SpriteLabelPool
  }): void {
    const bpm = session.getSnapshot().bpm
    const stride = Math.sin(session.clockSec * (bpm / 60) * Math.PI * 2)

    const kickP = session.actionProgress('kick')
    const smashP = session.actionProgress('smash')
    const hatP = session.actionProgress('hardhat')
    const springP = session.actionProgress('spring')
    const flub = session.flubProgress()

    // Base position at X = 0 (camera tracks Runner at X = 0), Y = runnerY
    let offsetX = 0
    let offsetY = 0
    let tiltZ = 0
    let scaleX = 1
    let scaleY = 1

    if (springP !== null) {
      const pop = Math.sin(springP * Math.PI)
      offsetY += pop * 0.14
      scaleY += pop * 0.08
      scaleX -= pop * 0.05
    }

    if (flub !== null) {
      const p = flub.progress
      const snap = Math.sin(Math.min(1, p * 1.45) * Math.PI)
      const decay = 1 - p
      const wobble = Math.sin(p * Math.PI * 7) * decay
      const squash = Math.sin(Math.min(1, p * 2.4) * Math.PI) * decay

      if (flub.kind === 'head-bonk') {
        // Cartoon vertical pancake bonk on falling nuisance hit
        offsetX = -snap * 0.18
        offsetY -= snap * 0.24
        tiltZ = wobble * 0.22
        scaleY = 1 - squash * 0.34
        scaleX = 1 + squash * 0.32
      } else {
        // Punchy backward knockback + lean-back recoil + impact squash
        offsetX = -snap * 0.48
        offsetY -= Math.sin(p * Math.PI) * 0.14
        tiltZ = snap * 0.56 + wobble * 0.18
        scaleX = 1 - squash * 0.24
        scaleY = 1 + squash * 0.2
      }

      // Position cartoon slam starburst + comic callout at the collision point
      let burstX = 0.36
      let burstY = 0.48
      if (flub.kind === 'head-bonk') {
        burstX = 0.02
        burstY = 0.96
      } else if (flub.kind === 'missed-jump' || flub.kind === 'missed-outline') {
        burstX = 0.1
        burstY = 0.14
      }
      const burstScale = Math.sin(Math.min(1, p * 1.6) * Math.PI) * 1.25
      this.slamBurstGroup.visible = burstScale > 0.05
      this.slamBurstGroup.position.set(burstX, burstY, 0.36)
      this.slamBurstGroup.rotation.z = p * 1.15
      this.slamBurstGroup.scale.setScalar(Math.max(0.01, burstScale))

      if (p < 0.85) {
        labels.place({
          spec: {
            text: flubCalloutText(flub.kind),
            color: '#fef08a',
            bgColor: 'rgba(185, 28, 28, 0.94)',
            borderColor: '#fde047',
            fontSizePx: 30,
            pill: true,
          },
          x: burstX + 0.14,
          y: runnerY + burstY + 0.46 + p * 0.45,
          z: 0.65,
          worldHeight: 0.38,
        })
      }
    } else {
      this.slamBurstGroup.visible = false
    }

    this.root.position.set(offsetX, runnerY + offsetY, 0)
    this.bodyRig.rotation.z = tiltZ
    this.bodyRig.scale.set(scaleX, scaleY, 1)

    // Update Wamdag rig (snare triggers a right-hand horizontal side-swipe)
    this.wamdag.update({
      stride,
      jumpProgress: springP,
      punchProgress: null,
      umbrellaActive: false,
      wince: flub !== null,
      kickProgress: kickP,
      swipeProgress: smashP,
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

    // Right-hand horizontal drumstick side-swipe + short directional slash trail
    if (smashP !== null) {
      const t = Math.min(1, smashP * 1.55)
      const easeOut = 1 - (1 - t) * (1 - t)
      const stickYaw = -1.15 + easeOut * 2.15
      this.drumstickGroup.visible = true
      this.drumstickGroup.rotation.z = 0.08
      this.drumstickGroup.rotation.y = stickYaw

      const trailP = Math.min(1, smashP * 1.4)
      const trailPulse = Math.sin(trailP * Math.PI)
      this.swipeArcMesh.visible = trailP < 1 && trailPulse > 0.08
      this.swipeArcMesh.rotation.y = stickYaw - Math.PI * 0.34
      this.swipeArcMesh.scale.setScalar(0.85 + trailPulse * 0.25)
    } else {
      this.drumstickGroup.visible = false
      this.swipeArcMesh.visible = false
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

    // Positive comic strike-spark when kicking, smashing, or hard-hat blocking
    const strikeP =
      kickP !== null && kickP < 0.5
        ? { p: kickP / 0.5, x: 0.56, y: 0.34 }
        : smashP !== null && smashP < 0.5
          ? { p: smashP / 0.5, x: 0.64, y: 0.48 }
          : hatP !== null && hatP < 0.4
            ? { p: hatP / 0.4, x: 0.04, y: 1.02 }
            : null

    if (strikeP && flub === null) {
      const s = Math.sin(strikeP.p * Math.PI)
      this.strikeSparkGroup.visible = s > 0.05
      this.strikeSparkGroup.position.set(strikeP.x, strikeP.y, 0.32)
      this.strikeSparkGroup.rotation.z = -strikeP.p * 1.4
      this.strikeSparkGroup.scale.setScalar(Math.max(0.01, s * 1.15))
    } else {
      this.strikeSparkGroup.visible = false
    }
  }

  dispose(): void {
    this.wamdag.dispose()
    for (const geo of this.geometries) {
      geo.dispose()
    }
  }
}
