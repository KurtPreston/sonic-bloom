import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { HeroState } from '../traversal/heroState'
import { CelMaterialCache, createCelMesh } from './celMaterial'
import { STORYBOOK_INK } from './inkCelMaterial'
import { Wamdag3D } from './wamdag3d'

// Cel-shaded 3D Wamdag runner and drum-reactive props (boxing glove, umbrella, crash shield)
export class Hero3D {
  private readonly root = new THREE.Group()
  private readonly bodyRig = new THREE.Group()
  private readonly wamdag = new Wamdag3D()
  private readonly groundShadow: THREE.Mesh

  // Action props
  private readonly punchGroup = new THREE.Group()
  private readonly punchArm: THREE.Mesh
  private readonly punchGlove: THREE.Mesh
  private readonly umbrellaGroup = new THREE.Group()
  private readonly umbrellaStick: THREE.Mesh
  private readonly umbrellaCanopy: THREE.Mesh
  private readonly missingStickBar: THREE.Mesh
  private readonly shieldMesh: THREE.Mesh

  private readonly geometries: THREE.BufferGeometry[] = []

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.root.name = 'wamdag-hero'
    parent.add(this.root)

    const outline = materials.getOutline(STORYBOOK_INK)

    // Ground contact shadow ellipse scaled to Wamdag's cozy pear base
    const shadowGeo = new THREE.CircleGeometry(0.34, 22)
    shadowGeo.rotateX(-Math.PI / 2)
    this.geometries.push(shadowGeo)
    this.groundShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: '#020617', transparent: true, opacity: 0.48 }),
    )
    this.groundShadow.position.set(0, 0.025, 0)
    this.root.add(this.groundShadow)

    this.root.add(this.bodyRig)

    // Orient Wamdag facing +X down the track with a slight 3/4 turn toward the camera
    this.wamdag.group.rotation.y = Math.PI / 2 - 0.24
    this.bodyRig.add(this.wamdag.group)

    // Snare boxing glove punch prop
    const snareColor = DRUM_VOICE_BY_ID.snare.color
    const armGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 8)
    armGeo.rotateZ(Math.PI / 2)
    const gloveGeo = new THREE.SphereGeometry(0.115, 12, 10)
    this.geometries.push(armGeo, gloveGeo)
    this.punchArm = new THREE.Mesh(armGeo, materials.getToon({ color: STORYBOOK_INK }))
    this.punchGlove = createCelMesh({
      geometry: gloveGeo,
      material: materials.getToon({ color: snareColor, emissive: snareColor, emissiveIntensity: 0.25 }),
      outlineMaterial: outline,
    })
    this.punchGroup.add(this.punchArm, this.punchGlove)
    this.punchGroup.visible = false
    this.bodyRig.add(this.punchGroup)

    // Hi-hat umbrella prop (stick + dome canopy) aligned with Wamdag's raised near/right hand
    const hatColor = DRUM_VOICE_BY_ID['hihat-closed'].color
    const stickGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8)
    const canopyGeo = new THREE.SphereGeometry(0.38, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.geometries.push(stickGeo, canopyGeo)
    this.umbrellaStick = new THREE.Mesh(stickGeo, materials.getToon({ color: STORYBOOK_INK }))
    this.umbrellaStick.position.set(0.15, 0.76, 0.28)
    this.umbrellaCanopy = createCelMesh({
      geometry: canopyGeo,
      material: materials.getToon({ color: hatColor, emissive: hatColor, emissiveIntensity: 0.22 }),
      outlineMaterial: outline,
      outlineScale: 1.04,
    })
    this.umbrellaCanopy.position.set(0.15, 1.04, 0.28)
    this.umbrellaGroup.add(this.umbrellaStick, this.umbrellaCanopy)
    this.umbrellaGroup.visible = false
    this.bodyRig.add(this.umbrellaGroup)

    // Red alert bar when open hi-hat is played instead of closed hi-hat
    const alertGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.7, 8)
    this.geometries.push(alertGeo)
    this.missingStickBar = new THREE.Mesh(
      alertGeo,
      materials.getToon({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.6, opacity: 0.8, transparent: true }),
    )
    this.missingStickBar.position.set(0.15, 0.76, 0.28)
    this.missingStickBar.visible = false
    this.bodyRig.add(this.missingStickBar)

    // Crash dome shield prop
    const crashColor = DRUM_VOICE_BY_ID.crash.color
    const shieldGeo = new THREE.SphereGeometry(0.62, 18, 14)
    this.geometries.push(shieldGeo)
    this.shieldMesh = new THREE.Mesh(
      shieldGeo,
      materials.getToon({
        color: crashColor,
        emissive: crashColor,
        emissiveIntensity: 0.45,
        opacity: 0.34,
        transparent: true,
      }),
    )
    this.shieldMesh.position.set(0.02, 0.46, 0)
    this.shieldMesh.visible = false
    this.bodyRig.add(this.shieldMesh)
  }

  // Animate hero pose & drum props from HeroState; returns body-center Y in world units
  update({ hero, bpm }: { readonly hero: HeroState; readonly bpm: number }): number {
    const strideFreq = (bpm / 60) * Math.PI * 2
    const stride = Math.sin(hero.clockSec * strideFreq)

    // Jump arc (kick) or fall dip (missed chasm)
    const jumpP = hero.actionProgress('jump')
    const fallP = hero.reactionProgress('fall')
    const bonkP = hero.reactionProgress('bonk')
    const knockP = hero.reactionProgress('knockback')
    const soakedP = hero.reactionProgress('soaked')

    let yOffset = Math.abs(stride) * 0.05
    let xOffset = 0
    let tiltZ = -0.06
    let squashY = 1
    let squashX = 1

    if (jumpP !== null) {
      const arc = Math.sin(jumpP * Math.PI)
      yOffset = arc * 0.92
      tiltZ = (0.5 - jumpP) * 0.32
      squashY = 1 + (arc - 0.5) * 0.14
      squashX = 1 / Math.sqrt(squashY)
    } else if (fallP !== null) {
      yOffset = -Math.sin(fallP * Math.PI) * 0.45
      tiltZ = -0.35
    }

    if (bonkP !== null) {
      xOffset = -Math.sin(bonkP * Math.PI) * 0.24
      tiltZ = Math.sin(bonkP * Math.PI) * 0.38
    } else if (knockP !== null) {
      xOffset = -Math.sin(knockP * Math.PI) * 0.32
      tiltZ = Math.sin(knockP * Math.PI) * 0.45
    } else if (soakedP !== null) {
      squashY = 0.88 + Math.sin(soakedP * Math.PI * 8) * 0.04
    }

    this.bodyRig.position.set(xOffset, yOffset, 0)
    this.bodyRig.rotation.set(0, 0, tiltZ)
    this.bodyRig.scale.set(squashX, squashY, squashX)

    // Shrink contact shadow as Wamdag jumps higher
    const shadowScale = Math.max(0.35, 1 - Math.max(0, yOffset) * 0.55)
    this.groundShadow.scale.setScalar(shadowScale)

    // Snare boxing glove punch
    const punchP = hero.actionProgress('punch')
    if (punchP !== null) {
      const reach =
        Math.sin(Math.min(1, punchP * 1.6) * Math.PI * 0.5) *
        (1 - Math.max(0, punchP - 0.6) * 2.5)
      const len = 0.16 + reach * 0.56
      this.punchGroup.visible = true
      this.punchArm.scale.set(1, len, 1)
      this.punchArm.position.set(0.2 + len * 0.5, 0.34, 0.08)
      this.punchGlove.position.set(0.2 + len, 0.34, 0.08)
    } else {
      this.punchGroup.visible = false
    }

    // Hi-hat umbrella (closed = full stick + canopy; open = floating canopy; pedal held = stick ready)
    const umbClosed = hero.actionProgress('umbrella')
    const umbOpen = hero.actionProgress('umbrella-open')
    const activeUmb = umbClosed ?? umbOpen
    const umbrellaActive = activeUmb !== null || hero.hiHatPedalDown
    if (umbrellaActive) {
      this.umbrellaGroup.visible = true
      const openAmt = activeUmb !== null ? Math.sin(Math.min(1, activeUmb * 2.2) * Math.PI * 0.5) : 0
      this.umbrellaStick.visible = umbClosed !== null || hero.hiHatPedalDown
      this.umbrellaCanopy.visible = activeUmb !== null
      this.umbrellaCanopy.scale.set(0.5 + openAmt * 0.6, 0.6 + openAmt * 0.4, 0.5 + openAmt * 0.6)
    } else {
      this.umbrellaGroup.visible = false
    }

    // Animate Wamdag's skeleton and facial expression
    const wince = bonkP !== null || knockP !== null || fallP !== null || soakedP !== null
    this.wamdag.update({
      stride,
      jumpProgress: jumpP,
      punchProgress: punchP,
      umbrellaActive,
      wince,
    })

    // Missing-stick red alert pulse
    const alertP = hero.missingStickAlertProgress()
    this.missingStickBar.visible = alertP !== null && Math.sin(alertP * Math.PI * 6) > 0

    // Crash dome shield
    const shieldP = hero.actionProgress('shield')
    if (shieldP !== null) {
      this.shieldMesh.visible = true
      const pulse = 1 + Math.sin(shieldP * Math.PI) * 0.16
      this.shieldMesh.scale.setScalar(pulse)
    } else {
      this.shieldMesh.visible = false
    }

    return yOffset + 0.58
  }

  dispose(): void {
    this.wamdag.dispose()
    for (const geo of this.geometries) {
      geo.dispose()
    }
    ;(this.groundShadow.material as THREE.Material).dispose()
    this.root.clear()
  }
}
