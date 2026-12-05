import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { HeroState } from '../traversal/heroState'
import { CelMaterialCache, createCelMesh } from './celMaterial'

const BUNNY_OUTLINE = '#5b4b8a'
const BUNNY_CREAM = '#fff5f7'
const BUNNY_PINK = '#f9a8d4'

// Cel-shaded 3D bunny runner and drum-reactive props (boxing glove, umbrella, crash shield)
export class Hero3D {
  private readonly root = new THREE.Group()
  private readonly bodyRig = new THREE.Group()
  private readonly leftEar: THREE.Group
  private readonly rightEar: THREE.Group
  private readonly leftLeg: THREE.Mesh
  private readonly rightLeg: THREE.Mesh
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
    this.root.name = 'bunny-hero'
    parent.add(this.root)

    const outline = materials.getOutline(BUNNY_OUTLINE)
    const cream = materials.getToon({ color: BUNNY_CREAM })
    const pink = materials.getToon({ color: BUNNY_PINK })
    const ink = materials.getToon({ color: '#1e1b2e' })

    // Ground contact shadow ellipse
    const shadowGeo = new THREE.CircleGeometry(0.28, 20)
    shadowGeo.rotateX(-Math.PI / 2)
    this.geometries.push(shadowGeo)
    this.groundShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: '#020617', transparent: true, opacity: 0.48 }),
    )
    this.groundShadow.position.set(0, 0.025, 0)
    this.root.add(this.groundShadow)

    this.root.add(this.bodyRig)

    // Torso (rounded pill)
    const torsoGeo = new THREE.SphereGeometry(0.21, 14, 12)
    torsoGeo.scale(0.95, 1.1, 0.85)
    this.geometries.push(torsoGeo)
    const torso = createCelMesh({ geometry: torsoGeo, material: cream, outlineMaterial: outline })
    torso.position.set(0, 0.25, 0)
    this.bodyRig.add(torso)

    // Head
    const headGeo = new THREE.SphereGeometry(0.19, 14, 12)
    headGeo.scale(1.04, 0.96, 0.95)
    this.geometries.push(headGeo)
    const head = createCelMesh({ geometry: headGeo, material: cream, outlineMaterial: outline })
    head.position.set(0.06, 0.54, 0)
    this.bodyRig.add(head)

    // Eyes & rosy cheek (facing +X along the track)
    const eyeGeo = new THREE.SphereGeometry(0.032, 8, 8)
    const cheekGeo = new THREE.SphereGeometry(0.036, 8, 8)
    this.geometries.push(eyeGeo, cheekGeo)
    for (const zSide of [-0.09, 0.09]) {
      const eye = new THREE.Mesh(eyeGeo, ink)
      eye.position.set(0.21, 0.57, zSide)
      this.bodyRig.add(eye)

      const cheek = new THREE.Mesh(cheekGeo, pink)
      cheek.position.set(0.19, 0.5, zSide * 1.3)
      this.bodyRig.add(cheek)
    }

    // Fluffy tail
    const tailGeo = new THREE.SphereGeometry(0.09, 10, 8)
    this.geometries.push(tailGeo)
    const tail = createCelMesh({ geometry: tailGeo, material: cream, outlineMaterial: outline })
    tail.position.set(-0.22, 0.21, 0)
    this.bodyRig.add(tail)

    // Long expressive bunny ears
    const earGeo = new THREE.CapsuleGeometry(0.05, 0.22, 6, 10)
    const innerEarGeo = new THREE.CapsuleGeometry(0.028, 0.16, 4, 8)
    this.geometries.push(earGeo, innerEarGeo)

    const buildEar = (zOffset: number): THREE.Group => {
      const pivot = new THREE.Group()
      pivot.position.set(0.02, 0.68, zOffset)
      const outer = createCelMesh({ geometry: earGeo, material: cream, outlineMaterial: outline })
      outer.position.set(0, 0.14, 0)
      const inner = new THREE.Mesh(innerEarGeo, pink)
      inner.position.set(0.03, 0.13, 0)
      pivot.add(outer, inner)
      this.bodyRig.add(pivot)
      return pivot
    }
    this.leftEar = buildEar(0.075)
    this.rightEar = buildEar(-0.075)

    // Pumping runner legs
    const legGeo = new THREE.CapsuleGeometry(0.052, 0.12, 5, 8)
    this.geometries.push(legGeo)
    this.leftLeg = createCelMesh({ geometry: legGeo, material: cream, outlineMaterial: outline })
    this.leftLeg.position.set(0, 0.09, 0.09)
    this.rightLeg = createCelMesh({ geometry: legGeo, material: cream, outlineMaterial: outline })
    this.rightLeg.position.set(0, 0.09, -0.09)
    this.bodyRig.add(this.leftLeg, this.rightLeg)

    // Snare boxing glove punch prop
    const snareColor = DRUM_VOICE_BY_ID.snare.color
    const armGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 8)
    armGeo.rotateZ(Math.PI / 2)
    const gloveGeo = new THREE.SphereGeometry(0.115, 12, 10)
    this.geometries.push(armGeo, gloveGeo)
    this.punchArm = new THREE.Mesh(armGeo, materials.getToon({ color: BUNNY_OUTLINE }))
    this.punchGlove = createCelMesh({
      geometry: gloveGeo,
      material: materials.getToon({ color: snareColor, emissive: snareColor, emissiveIntensity: 0.25 }),
      outlineMaterial: outline,
    })
    this.punchGroup.add(this.punchArm, this.punchGlove)
    this.punchGroup.visible = false
    this.bodyRig.add(this.punchGroup)

    // Hi-hat umbrella prop (stick + dome canopy)
    const hatColor = DRUM_VOICE_BY_ID['hihat-closed'].color
    const stickGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8)
    const canopyGeo = new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.geometries.push(stickGeo, canopyGeo)
    this.umbrellaStick = new THREE.Mesh(stickGeo, materials.getToon({ color: BUNNY_OUTLINE }))
    this.umbrellaStick.position.set(0.05, 0.66, 0.08)
    this.umbrellaCanopy = createCelMesh({
      geometry: canopyGeo,
      material: materials.getToon({ color: hatColor, emissive: hatColor, emissiveIntensity: 0.22 }),
      outlineMaterial: outline,
      outlineScale: 1.04,
    })
    this.umbrellaCanopy.position.set(0.05, 0.88, 0.08)
    this.umbrellaGroup.add(this.umbrellaStick, this.umbrellaCanopy)
    this.umbrellaGroup.visible = false
    this.bodyRig.add(this.umbrellaGroup)

    // Red alert bar when open hi-hat is played instead of closed hi-hat
    const alertGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.65, 8)
    this.geometries.push(alertGeo)
    this.missingStickBar = new THREE.Mesh(
      alertGeo,
      materials.getToon({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 0.6, opacity: 0.8, transparent: true }),
    )
    this.missingStickBar.position.set(0.05, 0.66, 0.08)
    this.missingStickBar.visible = false
    this.bodyRig.add(this.missingStickBar)

    // Crash dome shield prop
    const crashColor = DRUM_VOICE_BY_ID.crash.color
    const shieldGeo = new THREE.SphereGeometry(0.56, 18, 14)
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
    this.shieldMesh.position.set(0.04, 0.4, 0)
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

    let yOffset = Math.abs(stride) * 0.055
    let xOffset = 0
    let tiltZ = -0.08
    let squashY = 1
    let squashX = 1

    if (jumpP !== null) {
      const arc = Math.sin(jumpP * Math.PI)
      yOffset = arc * 0.92
      tiltZ = (0.5 - jumpP) * 0.35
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

    // Shrink contact shadow as bunny jumps higher
    const shadowScale = Math.max(0.35, 1 - Math.max(0, yOffset) * 0.55)
    this.groundShadow.scale.setScalar(shadowScale)

    // Animate ears and running legs
    const earSwing = jumpP !== null ? -0.38 : -0.18 + stride * 0.12
    this.leftEar.rotation.z = earSwing
    this.rightEar.rotation.z = earSwing - 0.08
    this.leftLeg.rotation.z = stride * 0.55
    this.rightLeg.rotation.z = -stride * 0.55

    // Snare boxing glove punch
    const punchP = hero.actionProgress('punch')
    if (punchP !== null) {
      const reach =
        Math.sin(Math.min(1, punchP * 1.6) * Math.PI * 0.5) *
        (1 - Math.max(0, punchP - 0.6) * 2.5)
      const len = 0.15 + reach * 0.55
      this.punchGroup.visible = true
      this.punchArm.scale.set(1, len, 1)
      this.punchArm.position.set(0.14 + len * 0.5, 0.32, 0.06)
      this.punchGlove.position.set(0.14 + len, 0.32, 0.06)
    } else {
      this.punchGroup.visible = false
    }

    // Hi-hat umbrella (closed = full stick + canopy; open = floating canopy; pedal held = stick ready)
    const umbClosed = hero.actionProgress('umbrella')
    const umbOpen = hero.actionProgress('umbrella-open')
    const activeUmb = umbClosed ?? umbOpen
    if (activeUmb !== null || hero.hiHatPedalDown) {
      this.umbrellaGroup.visible = true
      const openAmt = activeUmb !== null ? Math.sin(Math.min(1, activeUmb * 2.2) * Math.PI * 0.5) : 0
      this.umbrellaStick.visible = umbClosed !== null || hero.hiHatPedalDown
      this.umbrellaCanopy.visible = activeUmb !== null
      this.umbrellaCanopy.scale.set(0.5 + openAmt * 0.6, 0.6 + openAmt * 0.4, 0.5 + openAmt * 0.6)
    } else {
      this.umbrellaGroup.visible = false
    }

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

    return yOffset + 0.55
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    ;(this.groundShadow.material as THREE.Material).dispose()
    this.root.clear()
  }
}
