import * as THREE from 'three'
import type { CelMaterialCache } from './celMaterial'
import { createCelMesh } from './celMaterial'

const INK_COLOR = '#161326'
const DECK_TOP_Y = 0.5

// Shared kit placement coordinates in BossRig3D rigBody local space
export const DRUM_KIT_LAYOUT = {
  kickCenter: new THREE.Vector3(-0.52, 0.85, -0.04),
  snareCenter: new THREE.Vector3(-0.1, 0.96, -0.26),
  hihatCenter: new THREE.Vector3(-0.14, 1.15, 0.46),
  snareStrikeTarget: new THREE.Vector3(-0.1, 1.01, -0.26),
  hatStrikeTarget: new THREE.Vector3(-0.04, 1.15, 0.41),
} as const

export interface DrumKitUpdateParams {
  readonly kickHit: number
  readonly snareHit: number
  readonly hatHit: number
}

// Standard 3-piece acoustic kick, snare, and hi-hat drumkit with stands, pedals, and animated hardware
export class DrumKit3D {
  readonly group = new THREE.Group()
  readonly snareStrikeTarget = DRUM_KIT_LAYOUT.snareStrikeTarget.clone()
  readonly hatStrikeTarget = DRUM_KIT_LAYOUT.hatStrikeTarget.clone()

  private readonly materials: CelMaterialCache
  private readonly geometries: THREE.BufferGeometry[] = []

  // Animated drum and hardware parts
  private readonly kickDrumGroup = new THREE.Group()
  private readonly kickPedalPlate = new THREE.Group()
  private readonly kickBeaterPivot = new THREE.Group()
  private readonly snareAssembly = new THREE.Group()
  private snareBatterHead!: THREE.Mesh
  private readonly hihatTopGroup = new THREE.Group()
  private hihatTopCymbal!: THREE.Mesh
  private hihatBottomCymbal!: THREE.Mesh
  private readonly hihatPedalPlate = new THREE.Group()

  constructor(materials: CelMaterialCache) {
    this.materials = materials
    this.group.name = 'standard-drumkit-3d'

    this.buildKickDrum()
    this.buildKickPedal()
    this.buildSnareDrum()
    this.buildHiHat()
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  // Build bass drum shell with hoops, tension lugs, front/rear heads, and bracing spurs
  private buildKickDrum(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const shellMat = this.materials.getToon({ color: '#4c1d95' })
    const hoopMat = this.materials.getToon({ color: '#d97706' })
    const chromeMat = this.materials.getToon({ color: '#cbd5e1' })
    const headMat = this.materials.getToon({ color: '#f5f0e6' })
    const rubberMat = this.materials.getToon({ color: '#1e293b' })

    this.kickDrumGroup.position.copy(DRUM_KIT_LAYOUT.kickCenter)

    // Main cylindrical bass drum shell oriented along X (front head faces -X)
    const shellGeo = this.trackGeo(new THREE.CylinderGeometry(0.325, 0.325, 0.38, 22))
    shellGeo.rotateZ(Math.PI / 2)
    const shell = createCelMesh({
      geometry: shellGeo,
      material: shellMat,
      outlineMaterial: outline,
      outlineScale: 1.05,
    })
    this.kickDrumGroup.add(shell)

    // Front resonant head and rear batter head recessed slightly inside the hoops
    const headGeo = this.trackGeo(new THREE.CylinderGeometry(0.305, 0.305, 0.4, 22))
    headGeo.rotateZ(Math.PI / 2)
    this.kickDrumGroup.add(new THREE.Mesh(headGeo, headMat))

    // Raised wooden hoops ringing the front and rear rims
    const hoopGeo = this.trackGeo(new THREE.TorusGeometry(0.332, 0.024, 10, 24))
    hoopGeo.rotateY(Math.PI / 2)
    for (const xOff of [-0.195, 0.195]) {
      const hoop = createCelMesh({
        geometry: hoopGeo,
        material: hoopMat,
        outlineMaterial: outline,
        outlineScale: 1.06,
      })
      hoop.position.x = xOff
      this.kickDrumGroup.add(hoop)
    }

    // Chrome tension lugs spaced evenly around the shell circumference
    const lugGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.028, 0.028))
    const lugCount = 8
    for (let i = 0; i < lugCount; i += 1) {
      const angle = (i / lugCount) * Math.PI * 2 + Math.PI / 8
      const lug = new THREE.Mesh(lugGeo, chromeMat)
      lug.position.set(0, Math.cos(angle) * 0.335, Math.sin(angle) * 0.335)
      lug.rotation.x = angle
      this.kickDrumGroup.add(lug)
    }

    // Two angled bass drum spurs bracing the shell down onto the deck
    const spurGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.3, 8))
    const footGeo = this.trackGeo(new THREE.SphereGeometry(0.022, 8, 6))
    for (const side of [-1, 1]) {
      const spur = new THREE.Mesh(spurGeo, chromeMat)
      spur.position.set(-0.08, -0.22, side * 0.34)
      spur.rotation.x = side * 0.42
      spur.rotation.z = -0.22
      const foot = new THREE.Mesh(footGeo, rubberMat)
      foot.position.set(-0.12, -0.34, side * 0.41)
      this.kickDrumGroup.add(spur, foot)
    }

    this.group.add(this.kickDrumGroup)
  }

  // Build kick drum foot pedal and swinging felt beater behind the rear batter head
  private buildKickPedal(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const chromeMat = this.materials.getToon({ color: '#94a3b8' })
    const darkMetalMat = this.materials.getToon({ color: '#334155' })
    const feltMat = this.materials.getToon({ color: '#f8fafc' })

    const kickZ = DRUM_KIT_LAYOUT.kickCenter.z
    const pedalGroup = new THREE.Group()
    pedalGroup.position.set(-0.24, DECK_TOP_Y, kickZ)

    // Base plate resting flush on deck
    const basePlate = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.018, 0.13)),
      darkMetalMat,
    )
    basePlate.position.set(0.12, 0.009, 0)
    pedalGroup.add(basePlate)

    // Twin upright beater frame posts at the front of the pedal
    const postGeo = this.trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8))
    for (const zOff of [-0.048, 0.048]) {
      const post = new THREE.Mesh(postGeo, chromeMat)
      post.position.set(0, 0.075, zOff)
      pedalGroup.add(post)
    }

    // Hinged footboard angled upward toward Boots's right boot
    this.kickPedalPlate.position.set(0.26, 0.02, 0)
    const footboard = createCelMesh({
      geometry: this.trackGeo(new THREE.BoxGeometry(0.26, 0.022, 0.095)),
      material: chromeMat,
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    footboard.position.set(-0.12, 0.03, 0)
    footboard.rotation.z = -0.22
    this.kickPedalPlate.add(footboard)
    pedalGroup.add(this.kickPedalPlate)

    // Beater shaft and felt mallet pivoting forward to strike the rear batter head
    this.kickBeaterPivot.position.set(0, 0.12, 0)
    const shaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 8)),
      chromeMat,
    )
    shaft.position.y = 0.12
    const mallet = createCelMesh({
      geometry: this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.045, 12)),
      material: feltMat,
      outlineMaterial: outline,
      outlineScale: 1.1,
    })
    mallet.rotation.z = Math.PI / 2
    mallet.position.set(-0.01, 0.24, 0)
    this.kickBeaterPivot.add(shaft, mallet)
    pedalGroup.add(this.kickBeaterPivot)

    this.group.add(pedalGroup)
  }

  // Build snare drum with chrome shell, hoops, tension lugs, coated head, and tripod basket stand
  private buildSnareDrum(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const chromeMat = this.materials.getToon({ color: '#cbd5e1' })
    const standMat = this.materials.getToon({ color: '#94a3b8' })
    const darkMat = this.materials.getToon({ color: '#334155' })
    const headMat = this.materials.getToon({ color: '#f8fafc' })

    const { x, y, z } = DRUM_KIT_LAYOUT.snareCenter

    // Tripod base and center tube resting on deck
    this.addTripodStand({ x, z, topY: y - 0.1, legRadius: 0.16, legHeight: 0.16, standMat })

    // Three angled snare basket arms cradling the bottom hoop
    const armGeo = this.trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6))
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2 + 0.35
      const arm = new THREE.Mesh(armGeo, standMat)
      arm.position.set(x + Math.cos(angle) * 0.085, y - 0.11, z + Math.sin(angle) * 0.085)
      arm.rotation.z = -Math.cos(angle) * 0.72
      arm.rotation.x = Math.sin(angle) * 0.72
      this.group.add(arm)
    }

    // Snare drum body tilted slightly toward the drummer (+X)
    this.snareAssembly.position.set(x, y, z)
    this.snareAssembly.rotation.z = -0.1

    const shell = createCelMesh({
      geometry: this.trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.115, 20)),
      material: chromeMat,
      outlineMaterial: outline,
      outlineScale: 1.06,
    })
    this.snareAssembly.add(shell)

    // Top and bottom counterhoops
    const hoopGeo = this.trackGeo(new THREE.TorusGeometry(0.196, 0.014, 8, 22))
    hoopGeo.rotateX(Math.PI / 2)
    for (const yOff of [-0.056, 0.056]) {
      const hoop = createCelMesh({
        geometry: hoopGeo,
        material: darkMat,
        outlineMaterial: outline,
        outlineScale: 1.06,
      })
      hoop.position.y = yOff
      this.snareAssembly.add(hoop)
    }

    // Vertical tension lugs around the snare shell
    const lugGeo = this.trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.105, 6))
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2
      const lug = new THREE.Mesh(lugGeo, darkMat)
      lug.position.set(Math.cos(angle) * 0.197, 0, Math.sin(angle) * 0.197)
      this.snareAssembly.add(lug)
    }

    // Coated white top batter head that flashes on snare hits
    this.snareBatterHead = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.184, 0.184, 0.016, 20)),
      headMat,
    )
    this.snareBatterHead.position.y = 0.058
    this.snareAssembly.add(this.snareBatterHead)

    this.group.add(this.snareAssembly)
  }

  // Build hi-hat tripod stand, foot pedal, pull rod, and dual bronze cymbals with clutch
  private buildHiHat(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const standMat = this.materials.getToon({ color: '#94a3b8' })
    const darkMat = this.materials.getToon({ color: '#1e293b' })
    const bottomCymbalMat = this.materials.getToon({ color: '#ca8a04' })
    const topCymbalMat = this.materials.getToon({ color: '#facc15' })

    const { x, y, z } = DRUM_KIT_LAYOUT.hihatCenter

    // Tripod base and outer chrome stand tube up to the bottom cymbal seat
    this.addTripodStand({ x, z, topY: y - 0.03, legRadius: 0.17, legHeight: 0.18, standMat })

    // Thin center pull rod rising above the top cymbal
    const rod = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 8)),
      standMat,
    )
    rod.position.set(x, y + 0.05, z)
    this.group.add(rod)

    // Hi-hat foot pedal angled from the stand base toward Boots's left boot
    const pedalAnchor = new THREE.Group()
    pedalAnchor.position.set(x, DECK_TOP_Y, z)
    pedalAnchor.rotation.y = 0.34
    this.hihatPedalPlate.position.set(0.24, 0.02, 0)
    const pedalBoard = createCelMesh({
      geometry: this.trackGeo(new THREE.BoxGeometry(0.24, 0.02, 0.085)),
      material: standMat,
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    pedalBoard.position.set(-0.11, 0.028, 0)
    pedalBoard.rotation.z = -0.2
    this.hihatPedalPlate.add(pedalBoard)
    pedalAnchor.add(this.hihatPedalPlate)
    this.group.add(pedalAnchor)

    // Bottom hi-hat cymbal (shallow inverted bronze cone with center cup)
    const bottomGeo = this.trackGeo(new THREE.CylinderGeometry(0.21, 0.055, 0.026, 20))
    this.hihatBottomCymbal = createCelMesh({
      geometry: bottomGeo,
      material: bottomCymbalMat,
      outlineMaterial: outline,
      outlineScale: 1.06,
    })
    this.hihatBottomCymbal.position.set(x, y - 0.022, z)
    this.group.add(this.hihatBottomCymbal)

    // Top hi-hat cymbal group with raised bell dome and clutch nut (animates on hat hits)
    this.hihatTopGroup.position.set(x, y + 0.012, z)
    const topGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.21, 0.026, 20))
    this.hihatTopCymbal = createCelMesh({
      geometry: topGeo,
      material: topCymbalMat,
      outlineMaterial: outline,
      outlineScale: 1.06,
    })
    const bell = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.052, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
      topCymbalMat,
    )
    bell.position.y = 0.008
    const clutch = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.035, 8)),
      darkMat,
    )
    clutch.position.y = 0.052
    this.hihatTopGroup.add(this.hihatTopCymbal, bell, clutch)
    this.group.add(this.hihatTopGroup)
  }

  // Helper to build a chrome tripod drum stand resting on the deck
  private addTripodStand({
    x,
    z,
    topY,
    legRadius,
    legHeight,
    standMat,
  }: {
    readonly x: number
    readonly z: number
    readonly topY: number
    readonly legRadius: number
    readonly legHeight: number
    readonly standMat: THREE.Material
  }): void {
    const rubberMat = this.materials.getToon({ color: '#1e293b' })
    const tubeHeight = Math.max(0.1, topY - DECK_TOP_Y - 0.04)
    const tube = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.016, 0.02, tubeHeight, 8)),
      standMat,
    )
    tube.position.set(x, DECK_TOP_Y + 0.04 + tubeHeight * 0.5, z)
    this.group.add(tube)

    // Collar hub where the three tripod legs hinge
    const collar = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.045, 8)),
      rubberMat,
    )
    collar.position.set(x, DECK_TOP_Y + legHeight, z)
    this.group.add(collar)

    const legLen = Math.hypot(legRadius, legHeight)
    const legTilt = Math.atan2(legRadius, legHeight)
    const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.01, 0.01, legLen, 6))
    const footGeo = this.trackGeo(new THREE.SphereGeometry(0.018, 6, 5))

    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2 + 0.5
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)
      const leg = new THREE.Mesh(legGeo, standMat)
      leg.position.set(x + cosA * legRadius * 0.5, DECK_TOP_Y + legHeight * 0.5, z + sinA * legRadius * 0.5)
      leg.rotation.order = 'YXZ'
      leg.rotation.y = -angle
      leg.rotation.z = legTilt
      const foot = new THREE.Mesh(footGeo, rubberMat)
      foot.position.set(x + cosA * legRadius, DECK_TOP_Y + 0.014, z + sinA * legRadius)
      this.group.add(leg, foot)
    }
  }

  // Animate kick beater, snare recoil/flash, and hi-hat cymbal clack in response to hits
  update({ kickHit, snareHit, hatHit }: DrumKitUpdateParams): void {
    // Kick shell pulse + pedal depression + beater striking rear batter head
    this.kickDrumGroup.scale.setScalar(1 + kickHit * 0.1)
    this.kickPedalPlate.rotation.z = kickHit * 0.2
    this.kickBeaterPivot.rotation.z = -0.45 + kickHit * 0.72

    // Snare head flash and subtle downward strike recoil
    this.snareAssembly.position.y = DRUM_KIT_LAYOUT.snareCenter.y - snareHit * 0.018
    this.snareBatterHead.material = this.materials.getToon({
      color: snareHit > 0.1 ? '#fbbf24' : '#f8fafc',
      emissive: snareHit > 0.1 ? '#f59e0b' : '#000000',
      emissiveIntensity: snareHit > 0.1 ? 0.45 : 0,
    })

    // Hi-hat top cymbal snaps down onto bottom cymbal with a subtle shimmer tilt
    this.hihatTopGroup.position.y = DRUM_KIT_LAYOUT.hihatCenter.y + 0.014 - hatHit * 0.022
    this.hihatTopGroup.rotation.z = hatHit * 0.09
    this.hihatPedalPlate.rotation.z = hatHit * 0.15
    this.hihatTopCymbal.material = this.materials.getToon({
      color: hatHit > 0.1 ? '#38bdf8' : '#facc15',
      emissive: hatHit > 0.1 ? '#38bdf8' : '#000000',
      emissiveIntensity: hatHit > 0.1 ? 0.55 : 0,
    })
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    this.group.clear()
  }
}
