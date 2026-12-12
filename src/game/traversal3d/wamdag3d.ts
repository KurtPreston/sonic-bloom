import * as THREE from 'three'
import {
  STORYBOOK_INK,
  STORYBOOK_PAPER_LIT,
  STORYBOOK_PAPER_MID,
  STORYBOOK_PAPER_SHADOW,
  STORYBOOK_TRIM_LIT,
  STORYBOOK_TRIM_MID,
  STORYBOOK_TRIM_SHADOW,
  createInkCelMaterial,
  createInkMesh,
  createInkOutlineMaterial,
  createInkSkinnedMesh,
} from './inkCelMaterial'
import {
  WAMDAG_BONE_INDEX,
  WAMDAG_HEAD_BIND_Y,
  WAMDAG_HEAD_BIND_Z,
  buildWamdagArmGeometry,
  buildWamdagBodyGeometry,
  buildWamdagEarGeometry,
  buildWamdagFaceCapGeometry,
  buildWamdagFootGeometry,
  buildWamdagHoodOpeningGeometry,
  buildWamdagInkStrokeGeometry,
  buildWamdagOvalGeometry,
  buildWamdagTailGeometry,
  sampleWamdagBodyFrontZ,
  sampleWamdagFaceZ,
  sampleWamdagHoodOpeningXY,
} from './wamdagGeometry'

// Mint/sage pajama palette with warm cream face, dark charcoal slippers, and rosy blush
export const WAMDAG_PJ_LIT = '#9ee2c8'
export const WAMDAG_PJ_MID = '#76c4a8'
export const WAMDAG_PJ_SHADOW = '#4f967f'
export const WAMDAG_BLUSH_COLOR = '#f497b6'

export interface WamdagPalette {
  readonly lit: string
  readonly mid: string
  readonly shadow: string
  readonly blush: string
}

export const DEFAULT_WAMDAG_PALETTE: WamdagPalette = {
  lit: WAMDAG_PJ_LIT,
  mid: WAMDAG_PJ_MID,
  shadow: WAMDAG_PJ_SHADOW,
  blush: WAMDAG_BLUSH_COLOR,
}

// Warm coral/peach pajama palette for the Builder Wamdag in Dash co-op mode
export const BUILDER_WAMDAG_PALETTE: WamdagPalette = {
  lit: '#ffbe9f',
  mid: '#f28f6b',
  shadow: '#c45b42',
  blush: '#fb7185',
}

export interface WamdagSkeletonRig {
  readonly skeleton: THREE.Skeleton
  readonly root: THREE.Bone
  readonly spine: THREE.Bone
  readonly chest: THREE.Bone
  readonly head: THREE.Bone
  readonly leftEar: THREE.Bone
  readonly rightEar: THREE.Bone
  readonly leftArm: THREE.Bone
  readonly rightArm: THREE.Bone
  readonly tail: THREE.Bone
  readonly leftFoot: THREE.Bone
  readonly rightFoot: THREE.Bone
}

export interface WamdagAnimationParams {
  readonly stride: number
  readonly jumpProgress: number | null
  readonly punchProgress: number | null
  readonly umbrellaActive: boolean
  readonly wince: boolean
  readonly kickProgress?: number | null
  readonly swipeProgress?: number | null
}

// Rigged 3D Wamdag character in hooded mint/sage pajamas with pen-and-ink cel shading
export class Wamdag3D {
  readonly group = new THREE.Group()
  readonly rig: WamdagSkeletonRig

  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly normalFaceGroup = new THREE.Group()
  private readonly winceFaceGroup = new THREE.Group()

  constructor({ palette = DEFAULT_WAMDAG_PALETTE }: { readonly palette?: WamdagPalette } = {}) {
    this.group.name = 'wamdag-3d'

    // Pen-and-ink cel materials matching Boots' storybook shading style
    const pajamaMat = this.trackMat(
      createInkCelMaterial({
        litColor: palette.lit,
        midColor: palette.mid,
        shadowColor: palette.shadow,
        hatchScale: 6.2,
        hatchStrength: 0.48,
        rimInk: 0.36,
      }),
    )
    const faceMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_PAPER_LIT,
        midColor: STORYBOOK_PAPER_MID,
        shadowColor: STORYBOOK_PAPER_SHADOW,
        hatchScale: 6.4,
        hatchStrength: 0.42,
        rimInk: 0.3,
      }),
    )
    const slipperMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_TRIM_LIT,
        midColor: STORYBOOK_TRIM_MID,
        shadowColor: STORYBOOK_TRIM_SHADOW,
        hatchScale: 4.8,
        hatchStrength: 0.62,
        rimInk: 0.45,
      }),
    )
    const inkMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: STORYBOOK_INK, side: THREE.DoubleSide }),
    )
    const whiteMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#fdfaf3', side: THREE.DoubleSide }),
    )
    const blushMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: palette.blush,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
    )
    const bodyOutlineMat = this.trackMat(createInkOutlineMaterial({ outlineWidth: 0.017 }))
    const limbOutlineMat = this.trackMat(createInkOutlineMaterial({ outlineWidth: 0.014 }))

    // Construct articulated 11-bone skeleton in bind pose
    this.rig = this.createSkeleton()
    this.group.add(this.rig.root)
    this.group.updateMatrixWorld(true)
    this.rig.skeleton.calculateInverses()

    // Skinned pear-shaped pajama onesie body + hood
    const bodyGeo = this.trackGeo(buildWamdagBodyGeometry())
    const bodySkinned = createInkSkinnedMesh({
      geometry: bodyGeo,
      material: pajamaMat,
      outlineMaterial: bodyOutlineMat,
      skeleton: this.rig.skeleton,
    })
    this.group.add(bodySkinned.mesh, bodySkinned.outline)

    // Attach hood ears, face cutout + expressions, drawstring bow, buttons, arms, tail, and slippers
    this.buildEars({ pajamaMat, inkMat, outlineMat: limbOutlineMat })
    this.buildFaceAndHood({ faceMat, inkMat, whiteMat, blushMat })
    this.buildButtons(inkMat)
    this.buildArms({ pajamaMat, outlineMat: limbOutlineMat })
    this.buildTail({ pajamaMat, outlineMat: limbOutlineMat })
    this.buildFeet({ slipperMat, outlineMat: limbOutlineMat })

    // Initialize into neutral running pose
    this.update({
      stride: 0,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: false,
      wince: false,
    })
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat)
    return mat
  }

  // Create the 11-bone hierarchy ordered to match WAMDAG_BONE_INDEX
  private createSkeleton(): WamdagSkeletonRig {
    const root = new THREE.Bone()
    root.name = 'wamdag_root'
    root.position.set(0, 0.06, 0)

    const spine = new THREE.Bone()
    spine.name = 'wamdag_spine'
    spine.position.set(0, 0.18, 0.005)
    root.add(spine)

    const chest = new THREE.Bone()
    chest.name = 'wamdag_chest'
    chest.position.set(0, 0.16, 0.01)
    spine.add(chest)

    const head = new THREE.Bone()
    head.name = 'wamdag_head'
    head.position.set(0, WAMDAG_HEAD_BIND_Y - 0.4, WAMDAG_HEAD_BIND_Z - 0.015)
    chest.add(head)

    const leftEar = new THREE.Bone()
    leftEar.name = 'wamdag_left_ear'
    leftEar.position.set(0.162, 0.205, -0.01)
    head.add(leftEar)

    const rightEar = new THREE.Bone()
    rightEar.name = 'wamdag_right_ear'
    rightEar.position.set(-0.162, 0.205, -0.01)
    head.add(rightEar)

    const leftArm = new THREE.Bone()
    leftArm.name = 'wamdag_left_arm'
    leftArm.position.set(0.24, -0.05, 0.105)
    chest.add(leftArm)

    const rightArm = new THREE.Bone()
    rightArm.name = 'wamdag_right_arm'
    rightArm.position.set(-0.24, -0.05, 0.105)
    chest.add(rightArm)

    const tail = new THREE.Bone()
    tail.name = 'wamdag_tail'
    tail.position.set(0, 0.065, -0.35)
    root.add(tail)

    const leftFoot = new THREE.Bone()
    leftFoot.name = 'wamdag_left_foot'
    leftFoot.position.set(0.13, -0.058, 0.115)
    root.add(leftFoot)

    const rightFoot = new THREE.Bone()
    rightFoot.name = 'wamdag_right_foot'
    rightFoot.position.set(-0.13, -0.058, 0.115)
    root.add(rightFoot)

    const bones: THREE.Bone[] = []
    bones[WAMDAG_BONE_INDEX.root] = root
    bones[WAMDAG_BONE_INDEX.spine] = spine
    bones[WAMDAG_BONE_INDEX.chest] = chest
    bones[WAMDAG_BONE_INDEX.head] = head
    bones[WAMDAG_BONE_INDEX.leftEar] = leftEar
    bones[WAMDAG_BONE_INDEX.rightEar] = rightEar
    bones[WAMDAG_BONE_INDEX.leftArm] = leftArm
    bones[WAMDAG_BONE_INDEX.rightArm] = rightArm
    bones[WAMDAG_BONE_INDEX.tail] = tail
    bones[WAMDAG_BONE_INDEX.leftFoot] = leftFoot
    bones[WAMDAG_BONE_INDEX.rightFoot] = rightFoot

    const skeleton = new THREE.Skeleton(bones)
    return {
      skeleton,
      root,
      spine,
      chest,
      head,
      leftEar,
      rightEar,
      leftArm,
      rightArm,
      tail,
      leftFoot,
      rightFoot,
    }
  }

  // Rounded-triangle pajama hood ears with crisp ink inner-ear triangles
  private buildEars({
    pajamaMat,
    inkMat,
    outlineMat,
  }: {
    readonly pajamaMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    const earGeo = this.trackGeo(buildWamdagEarGeometry())
    const innerEarGeo = this.trackGeo(
      buildWamdagInkStrokeGeometry(
        [
          [-0.025, 0.026, 0.042],
          [0, 0.098, 0.028],
          [0.025, 0.026, 0.042],
        ],
        0.006,
        6,
      ),
    )

    for (const [bone, side] of [
      [this.rig.leftEar, 1],
      [this.rig.rightEar, -1],
    ] as const) {
      const ear = createInkMesh({ geometry: earGeo, material: pajamaMat, outlineMaterial: outlineMat })
      ear.rotation.z = -side * 0.22
      ear.rotation.x = 0.08
      const inner = new THREE.Mesh(innerEarGeo, inkMat)
      ear.add(inner)
      bone.add(ear)
    }
  }

  // Wide oval hood opening, warm cream face dome, glossy oval eyes, blush marks, cute mouth, and drawstring bow
  private buildFaceAndHood({
    faceMat,
    inkMat,
    whiteMat,
    blushMat,
  }: {
    readonly faceMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly whiteMat: THREE.Material
    readonly blushMat: THREE.Material
  }): void {
    const head = this.rig.head

    // Warm cream face dome flush inside the hood opening
    const faceCapGeo = this.trackGeo(buildWamdagFaceCapGeometry())
    head.add(new THREE.Mesh(faceCapGeo, faceMat))

    // Bold black ink hood opening rim
    const hoodRimGeo = this.trackGeo(buildWamdagHoodOpeningGeometry())
    head.add(new THREE.Mesh(hoodRimGeo, inkMat))

    // Drawstring ribbon bow tied at the lower-right rim of the hood opening (matches front sketch)
    const bowAnchor = sampleWamdagHoodOpeningXY(Math.PI * 0.78)
    const bowGroup = new THREE.Group()
    bowGroup.position.set(
      bowAnchor.x,
      bowAnchor.y,
      sampleWamdagFaceZ(bowAnchor.x, bowAnchor.y, 0.013),
    )
    bowGroup.rotation.z = 0.22
    const knot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.012, 8, 6)), inkMat)
    bowGroup.add(knot)
    for (const side of [-1, 1]) {
      const loopGeo = this.trackGeo(
        buildWamdagInkStrokeGeometry(
          [
            [0, 0, 0],
            [side * 0.032, 0.014, 0.008],
            [side * 0.034, -0.012, 0.006],
            [0, -0.003, 0],
          ],
          0.0052,
          8,
        ),
      )
      const tailGeo = this.trackGeo(
        buildWamdagInkStrokeGeometry(
          [
            [0, -0.004, 0],
            [side * 0.012, -0.026, 0.005],
            [side * 0.02, -0.044, 0.004],
          ],
          0.0048,
          6,
        ),
      )
      bowGroup.add(new THREE.Mesh(loopGeo, inkMat), new THREE.Mesh(tailGeo, inkMat))
    }
    head.add(bowGroup)

    // Rosy cheek blush ovals + tiny diagonal ink hash marks (//) under each eye
    const blushOvalGeo = this.trackGeo(buildWamdagOvalGeometry(0.028, 0.016))
    for (const side of [-1, 1]) {
      const bx = side * 0.098
      const by = 0.002
      const bz = sampleWamdagFaceZ(bx, by, 0.009)
      const blush = new THREE.Mesh(blushOvalGeo, blushMat)
      blush.position.set(bx, by, bz)
      blush.rotation.y = side * 0.34
      head.add(blush)

      // Two crisp diagonal blush ticks matching both sketches
      for (const tickOff of [-0.008, 0.008]) {
        const tx = bx + tickOff
        const tz = sampleWamdagFaceZ(tx, by, 0.013)
        const tickGeo = this.trackGeo(
          buildWamdagInkStrokeGeometry(
            [
              [tx - 0.004, by - 0.009, tz],
              [tx + 0.004, by + 0.007, tz],
            ],
            0.0034,
            4,
          ),
        )
        head.add(new THREE.Mesh(tickGeo, inkMat))
      }
    }

    // Normal happy eyes: glossy vertical black ovals with crisp white catchlight dots
    const eyeGeo = this.trackGeo(buildWamdagOvalGeometry(0.019, 0.029))
    const catchlightGeo = this.trackGeo(buildWamdagOvalGeometry(0.0065, 0.009))
    for (const side of [-1, 1]) {
      const ex = side * 0.072
      const ey = 0.048
      const ez = sampleWamdagFaceZ(ex, ey, 0.013)
      const eyeGroup = new THREE.Group()
      eyeGroup.position.set(ex, ey, ez)
      eyeGroup.rotation.y = side * 0.25

      const eye = new THREE.Mesh(eyeGeo, inkMat)
      const catchlight = new THREE.Mesh(catchlightGeo, whiteMat)
      catchlight.position.set(-0.004, 0.009, 0.003)
      eyeGroup.add(eye, catchlight)
      this.normalFaceGroup.add(eyeGroup)
    }

    // Cute small smiling mouth (tiny wide rounded smile matching sketches)
    const mouthY = 0.028
    const mouthZ = sampleWamdagFaceZ(0, mouthY, 0.014)
    const mouthUpperGeo = this.trackGeo(
      buildWamdagInkStrokeGeometry(
        [
          [-0.022, mouthY + 0.005, mouthZ],
          [0, mouthY + 0.009, mouthZ + 0.002],
          [0.022, mouthY + 0.005, mouthZ],
        ],
        0.0048,
        8,
      ),
    )
    const mouthLowerGeo = this.trackGeo(
      buildWamdagInkStrokeGeometry(
        [
          [-0.022, mouthY + 0.005, mouthZ],
          [-0.011, mouthY - 0.01, mouthZ + 0.001],
          [0, mouthY - 0.004, mouthZ + 0.002],
          [0.011, mouthY - 0.01, mouthZ + 0.001],
          [0.022, mouthY + 0.005, mouthZ],
        ],
        0.0048,
        12,
      ),
    )
    this.normalFaceGroup.add(
      new THREE.Mesh(mouthUpperGeo, inkMat),
      new THREE.Mesh(mouthLowerGeo, inkMat),
    )
    head.add(this.normalFaceGroup)

    // Wince/reaction face (> < eyes + small wavy mouth) for bonk, knockback, fall, or soaked
    for (const side of [-1, 1]) {
      const zOuter = sampleWamdagFaceZ(side * 0.095, 0.048, 0.012)
      const zInner = sampleWamdagFaceZ(side * 0.046, 0.048, 0.014)
      const winceEyeGeo = this.trackGeo(
        buildWamdagInkStrokeGeometry(
          [
            [side * 0.095, 0.068, zOuter],
            [side * 0.046, 0.048, zInner],
            [side * 0.095, 0.028, zOuter],
          ],
          0.0068,
          6,
        ),
      )
      this.winceFaceGroup.add(new THREE.Mesh(winceEyeGeo, inkMat))
    }
    const winceMouthGeo = this.trackGeo(
      buildWamdagInkStrokeGeometry(
        [
          [-0.024, mouthY - 0.004, mouthZ],
          [-0.01, mouthY + 0.007, mouthZ + 0.002],
          [0.01, mouthY - 0.005, mouthZ + 0.002],
          [0.024, mouthY + 0.005, mouthZ],
        ],
        0.005,
        10,
      ),
    )
    this.winceFaceGroup.add(new THREE.Mesh(winceMouthGeo, inkMat))
    this.winceFaceGroup.visible = false
    head.add(this.winceFaceGroup)
  }

  // Three vertical pajama buttons down the front center of the onesie
  private buildButtons(inkMat: THREE.Material): void {
    const buttonGeo = this.trackGeo(new THREE.SphereGeometry(0.017, 10, 8))
    buttonGeo.scale(1, 1, 0.55)

    const buttonSpecs: readonly { readonly worldY: number; readonly bone: THREE.Bone; readonly boneY: number; readonly boneZ: number }[] = [
      { worldY: 0.37, bone: this.rig.chest, boneY: 0.4, boneZ: 0.015 },
      { worldY: 0.29, bone: this.rig.spine, boneY: 0.24, boneZ: 0.005 },
      { worldY: 0.21, bone: this.rig.spine, boneY: 0.24, boneZ: 0.005 },
    ]
    for (const spec of buttonSpecs) {
      const btn = new THREE.Mesh(buttonGeo, inkMat)
      const frontZ = sampleWamdagBodyFrontZ(0, spec.worldY, 0.006)
      btn.position.set(0, spec.worldY - spec.boneY, frontZ - spec.boneZ)
      spec.bone.add(btn)
    }
  }

  // Short stubby flipper/mitten pajama sleeves attached to the chest
  private buildArms({
    pajamaMat,
    outlineMat,
  }: {
    readonly pajamaMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    const armGeo = this.trackGeo(buildWamdagArmGeometry())
    for (const [bone, side] of [
      [this.rig.leftArm, 1],
      [this.rig.rightArm, -1],
    ] as const) {
      const arm = createInkMesh({ geometry: armGeo, material: pajamaMat, outlineMaterial: outlineMat })
      arm.rotation.y = side * 0.28
      arm.rotation.x = -0.18
      bone.add(arm)
    }
  }

  // Small stubby rounded tail nub poking out the lower back
  private buildTail({
    pajamaMat,
    outlineMat,
  }: {
    readonly pajamaMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    const tailGeo = this.trackGeo(buildWamdagTailGeometry())
    const tailMesh = createInkMesh({
      geometry: tailGeo,
      material: pajamaMat,
      outlineMaterial: outlineMat,
    })
    this.rig.tail.add(tailMesh)
  }

  // Dark charcoal oval slippers peeking out from beneath the pajama hem
  private buildFeet({
    slipperMat,
    outlineMat,
  }: {
    readonly slipperMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    const footGeo = this.trackGeo(buildWamdagFootGeometry())
    for (const [bone, side] of [
      [this.rig.leftFoot, 1],
      [this.rig.rightFoot, -1],
    ] as const) {
      const foot = createInkMesh({
        geometry: footGeo,
        material: slipperMat,
        outlineMaterial: outlineMat,
      })
      foot.rotation.y = side * 0.14
      bone.add(foot)
    }
  }

  // Pose skeleton & facial expression for running, jumping, kicking, swiping, punching, umbrella, and reactions
  update({
    stride,
    jumpProgress,
    punchProgress,
    umbrellaActive,
    wince,
    kickProgress = null,
    swipeProgress = null,
  }: WamdagAnimationParams): void {
    const isJumping = jumpProgress !== null
    const jumpArc = isJumping ? Math.sin(jumpProgress * Math.PI) : 0
    const isKicking = kickProgress !== null
    const kickArc = isKicking ? Math.sin(kickProgress * Math.PI) : 0
    const isSwiping = swipeProgress !== null
    const swipeSweep = isSwiping ? Math.sin(Math.min(1, swipeProgress * 1.35) * Math.PI) : 0

    // Swap happy face vs wince face on hit reactions
    this.normalFaceGroup.visible = !wince
    this.winceFaceGroup.visible = wince

    // Cozy upper-body bob and joyful stride sway (with torso twist on right-hand side-swipe)
    this.rig.spine.rotation.x = wince
      ? 0.12
      : isJumping
        ? -0.12 + jumpArc * 0.16
        : 0.05 + Math.abs(stride) * 0.04
    this.rig.spine.rotation.z = isJumping ? 0 : stride * 0.05
    this.rig.chest.rotation.y = isSwiping
      ? -0.25 + swipeSweep * 0.78
      : isJumping
        ? 0
        : stride * 0.07
    // Keep head pitch gentle so the flush face cap never dips into the chest mesh
    this.rig.head.rotation.x = wince ? 0.05 : isJumping ? -0.08 : -Math.abs(stride) * 0.04

    // Expressive ear wiggle on stride, swept back slightly during jumps or winces
    const earFlop = wince ? -0.22 : isJumping ? -0.18 - jumpArc * 0.15 : stride * 0.1
    this.rig.leftEar.rotation.x = earFlop
    this.rig.rightEar.rotation.x = -earFlop * 0.65
    this.rig.leftEar.rotation.z = wince ? -0.18 : jumpArc * 0.12
    this.rig.rightEar.rotation.z = wince ? 0.18 : -jumpArc * 0.12

    // Stubby arms: swing briskly while running, raise joyfully when jumping, side-swipe right arm on snare
    if (isSwiping) {
      // Right arm sweeps horizontally across the front; left arm counter-balances back
      this.rig.rightArm.rotation.x = -0.62
      this.rig.rightArm.rotation.y = -1.05 + swipeSweep * 2.05
      this.rig.leftArm.rotation.x = 0.25
      this.rig.leftArm.rotation.y = 0.35
    } else if (isJumping) {
      this.rig.leftArm.rotation.x = -0.58 - jumpArc * 0.25
      this.rig.rightArm.rotation.x = -0.58 - jumpArc * 0.25
      this.rig.leftArm.rotation.y = 0.22
      this.rig.rightArm.rotation.y = -0.22
    } else if (umbrellaActive) {
      // Raise the near (right) arm so the umbrella hold reads clearly from the side camera
      this.rig.rightArm.rotation.x = -0.88
      this.rig.leftArm.rotation.x = stride * 0.45
      this.rig.rightArm.rotation.y = -0.14
      this.rig.leftArm.rotation.y = 0.08
    } else if (punchProgress !== null) {
      this.rig.leftArm.rotation.x = -0.35
      this.rig.rightArm.rotation.x = 0.25
      this.rig.leftArm.rotation.y = 0.18
      this.rig.rightArm.rotation.y = -0.12
    } else {
      this.rig.leftArm.rotation.x = -0.1 + stride * 0.45
      this.rig.rightArm.rotation.x = -0.1 - stride * 0.45
      this.rig.leftArm.rotation.y = 0.08
      this.rig.rightArm.rotation.y = -0.08
    }

    // Playful tail wag on the beat
    this.rig.tail.rotation.y = stride * 0.26
    this.rig.tail.rotation.x = isJumping ? -0.25 : Math.abs(stride) * 0.14

    // Pattering charcoal slippers kept cleanly below the onesie hem so both feet stay visible
    if (isKicking) {
      this.rig.rightFoot.rotation.x = -0.85 * kickArc
      this.rig.rightFoot.position.y = -0.02 + 0.14 * kickArc
      this.rig.rightFoot.position.z = 0.14 + 0.18 * kickArc
      this.rig.leftFoot.rotation.x = 0.25 * kickArc
      this.rig.leftFoot.position.y = -0.06
      this.rig.leftFoot.position.z = 0.08
    } else if (isJumping) {
      this.rig.leftFoot.rotation.x = 0.35 * jumpArc
      this.rig.rightFoot.rotation.x = -0.15 * jumpArc
      this.rig.leftFoot.position.y = -0.058
      this.rig.rightFoot.position.y = -0.058
      this.rig.leftFoot.position.z = 0.115
      this.rig.rightFoot.position.z = 0.115
    } else {
      this.rig.leftFoot.rotation.x = stride * 0.32
      this.rig.rightFoot.rotation.x = -stride * 0.32
      this.rig.leftFoot.position.y = -0.06 + Math.max(0, stride) * 0.012
      this.rig.rightFoot.position.y = -0.06 + Math.max(0, -stride) * 0.012
      this.rig.leftFoot.position.z = 0.115 + stride * 0.045
      this.rig.rightFoot.position.z = 0.115 - stride * 0.045
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    for (const mat of this.materials) {
      mat.dispose()
    }
    this.group.clear()
  }
}
