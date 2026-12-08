import * as THREE from 'three'
import {
  BOOTS_BONE_INDEX,
  buildBootCuffGeometry,
  buildBootShaftGeometry,
  buildBootSoleGeometry,
  buildBootTrimRingGeometry,
  buildBootsBodyGeometry,
  buildBootsTailGeometry,
  buildCatEarGeometry,
  buildFelineThighGeometry,
  buildHoodFaceCapGeometry,
  buildHoodOpeningGeometry,
  buildInkStrokeGeometry,
  buildSparkleGeometry,
  buildTrapezoidEyeGeometry,
  buildTrianglePupilGeometry,
  sampleHeadFaceZ,
} from './bootsCatGeometry'
import {
  STORYBOOK_BOOT_LIT,
  STORYBOOK_BOOT_MID,
  STORYBOOK_BOOT_SHADOW,
  STORYBOOK_INK,
  STORYBOOK_PAPER_LIT,
  STORYBOOK_PAPER_MID,
  STORYBOOK_PAPER_SHADOW,
  STORYBOOK_SUIT_LIT,
  STORYBOOK_SUIT_MID,
  STORYBOOK_SUIT_SHADOW,
  STORYBOOK_TRIM_LIT,
  STORYBOOK_TRIM_MID,
  STORYBOOK_TRIM_SHADOW,
  createInkCelMaterial,
  createInkMesh,
  createInkOutlineMaterial,
  createInkSkinnedMesh,
} from './inkCelMaterial'

export interface BootsAnimationParams {
  readonly rawBeat: number
  readonly kickHit: number
  readonly snareHit: number
  readonly hatHit: number
  readonly defeatGrimace?: boolean
}

export interface BootsDrumTargets {
  readonly snareTarget: THREE.Vector3
  readonly hatTarget: THREE.Vector3
}

const LEFT_STICK_TIP_LOCAL = new THREE.Vector3(-0.01, 0.01, 0.5)
const RIGHT_STICK_TIP_LOCAL = new THREE.Vector3(0.01, 0.01, 0.5)

export interface BootsSkeletonRig {
  readonly skeleton: THREE.Skeleton
  readonly root: THREE.Bone
  readonly spine: THREE.Bone
  readonly chest: THREE.Bone
  readonly head: THREE.Bone
  readonly leftEar: THREE.Bone
  readonly rightEar: THREE.Bone
  readonly leftShoulder: THREE.Bone
  readonly leftElbow: THREE.Bone
  readonly rightShoulder: THREE.Bone
  readonly rightElbow: THREE.Bone
  readonly tailBase: THREE.Bone
  readonly tailMid: THREE.Bone
  readonly tailTip: THREE.Bone
  readonly leftHip: THREE.Bone
  readonly leftAnkle: THREE.Bone
  readonly rightHip: THREE.Bone
  readonly rightAnkle: THREE.Bone
}

// Rigged 3D Boots the Cat with full THREE.Skeleton, pen-and-ink cel shading, and seated drumming pose
export class BootsCat3D {
  readonly group = new THREE.Group()
  readonly rig: BootsSkeletonRig

  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly normalEyesGroup = new THREE.Group()
  private readonly grimaceEyesGroup = new THREE.Group()
  private readonly leftBrow = new THREE.Group()
  private readonly rightBrow = new THREE.Group()
  private drumTargets: BootsDrumTargets | null = null

  // Reusable scratch math objects for per-frame 2-bone arm IK
  private readonly chestMatrix = new THREE.Matrix4()
  private readonly chestInvMatrix = new THREE.Matrix4()
  private readonly ikTargetLocal = new THREE.Vector3()
  private readonly ikTargetChest = new THREE.Vector3()

  constructor() {
    this.group.name = 'boots-the-cat-3d'

    // Storybook cel materials: cream cat fur, purple bodysuit, brown boots with black trim
    const paperMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_PAPER_LIT,
        midColor: STORYBOOK_PAPER_MID,
        shadowColor: STORYBOOK_PAPER_SHADOW,
        hatchScale: 6.2,
        hatchStrength: 0.56,
        rimInk: 0.36,
      }),
    )
    const suitMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_SUIT_LIT,
        midColor: STORYBOOK_SUIT_MID,
        shadowColor: STORYBOOK_SUIT_SHADOW,
        hatchScale: 6.2,
        hatchStrength: 0.58,
        rimInk: 0.38,
      }),
    )
    const bootMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_BOOT_LIT,
        midColor: STORYBOOK_BOOT_MID,
        shadowColor: STORYBOOK_BOOT_SHADOW,
        hatchScale: 5.5,
        hatchStrength: 0.62,
        rimInk: 0.42,
      }),
    )
    const soleMat = this.trackMat(
      createInkCelMaterial({
        litColor: STORYBOOK_TRIM_LIT,
        midColor: STORYBOOK_TRIM_MID,
        shadowColor: STORYBOOK_TRIM_SHADOW,
        hatchScale: 4.5,
        hatchStrength: 0.65,
        rimInk: 0.48,
      }),
    )
    const stickMat = this.trackMat(
      createInkCelMaterial({
        litColor: '#f4ecd8',
        midColor: '#dfd3b8',
        shadowColor: '#bfb294',
        hatchScale: 5.5,
        hatchStrength: 0.35,
        rimInk: 0.3,
      }),
    )
    const inkMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: STORYBOOK_INK, side: THREE.DoubleSide }),
    )
    const whiteMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#fdfaf3', side: THREE.DoubleSide }),
    )
    const bodyOutlineMat = this.trackMat(createInkOutlineMaterial({ outlineWidth: 0.017 }))
    const limbOutlineMat = this.trackMat(createInkOutlineMaterial({ outlineWidth: 0.014 }))
    const thinOutlineMat = this.trackMat(createInkOutlineMaterial({ outlineWidth: 0.010 }))

    // Construct articulated 17-bone skeleton in bind pose
    this.rig = this.createSkeleton()
    this.group.add(this.rig.root)
    this.group.updateMatrixWorld(true)
    this.rig.skeleton.calculateInverses()

    // Skinned seated purple onesie body + hood
    const bodyGeo = this.trackGeo(buildBootsBodyGeometry())
    const bodySkinned = createInkSkinnedMesh({
      geometry: bodyGeo,
      material: suitMat,
      outlineMaterial: bodyOutlineMat,
      skeleton: this.rig.skeleton,
    })
    this.group.add(bodySkinned.mesh, bodySkinned.outline)

    // Skinned curved striped tail (cat fur)
    const { tailGeo, stripeGeos } = buildBootsTailGeometry()
    this.trackGeo(tailGeo)
    const tailSkinned = createInkSkinnedMesh({
      geometry: tailGeo,
      material: paperMat,
      outlineMaterial: limbOutlineMat,
      skeleton: this.rig.skeleton,
    })
    this.group.add(tailSkinned.mesh, tailSkinned.outline)

    for (const stripeGeo of stripeGeos) {
      this.trackGeo(stripeGeo)
      const stripeMesh = new THREE.SkinnedMesh(stripeGeo, inkMat)
      stripeMesh.bind(this.rig.skeleton)
      stripeMesh.frustumCulled = false
      this.group.add(stripeMesh)
    }

    // Attach hoodie ears, cream face + tall hood opening, arms/paws, drumsticks, and brown/black boots
    this.buildEars({ suitMat, inkMat, outlineMat: limbOutlineMat })
    this.buildFaceAndHood({ paperMat, inkMat, whiteMat })
    this.buildArm({
      side: 1,
      shoulder: this.rig.leftShoulder,
      elbow: this.rig.leftElbow,
      suitMat,
      paperMat,
      inkMat,
      stickMat,
      outlineMat: limbOutlineMat,
      stickOutlineMat: thinOutlineMat,
    })
    this.buildArm({
      side: -1,
      shoulder: this.rig.rightShoulder,
      elbow: this.rig.rightElbow,
      suitMat,
      paperMat,
      inkMat,
      stickMat,
      outlineMat: limbOutlineMat,
      stickOutlineMat: thinOutlineMat,
    })
    this.buildSeatedBoot({
      side: 1,
      hip: this.rig.leftHip,
      ankle: this.rig.leftAnkle,
      suitMat,
      bootMat,
      soleMat,
      inkMat,
      outlineMat: limbOutlineMat,
    })
    this.buildSeatedBoot({
      side: -1,
      hip: this.rig.rightHip,
      ankle: this.rig.rightAnkle,
      suitMat,
      bootMat,
      soleMat,
      inkMat,
      outlineMat: limbOutlineMat,
    })

    // Initialize into natural seated drumming pose
    this.update({ rawBeat: 0, kickHit: 0, snareHit: 0, hatHit: 0 })
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat)
    return mat
  }

  // Create the 17-bone hierarchy ordered to match BOOTS_BONE_INDEX
  private createSkeleton(): BootsSkeletonRig {
    const root = new THREE.Bone()
    root.name = 'boots_root'
    root.position.set(0, 0.08, 0)

    const spine = new THREE.Bone()
    spine.name = 'boots_spine'
    spine.position.set(0, 0.22, 0.01)
    root.add(spine)

    const chest = new THREE.Bone()
    chest.name = 'boots_chest'
    chest.position.set(0, 0.20, 0.02)
    spine.add(chest)

    const head = new THREE.Bone()
    head.name = 'boots_head'
    head.position.set(0, 0.26, 0.025)
    chest.add(head)

    const leftEar = new THREE.Bone()
    leftEar.name = 'boots_left_ear'
    leftEar.position.set(0.175, 0.205, -0.02)
    head.add(leftEar)

    const rightEar = new THREE.Bone()
    rightEar.name = 'boots_right_ear'
    rightEar.position.set(-0.175, 0.205, -0.02)
    head.add(rightEar)

    const leftShoulder = new THREE.Bone()
    leftShoulder.name = 'boots_left_shoulder'
    leftShoulder.position.set(0.222, -0.02, 0.065)
    leftShoulder.rotation.order = 'YXZ'
    chest.add(leftShoulder)

    const leftElbow = new THREE.Bone()
    leftElbow.name = 'boots_left_elbow'
    leftElbow.position.set(0.02, -0.10, 0.14)
    leftShoulder.add(leftElbow)

    const rightShoulder = new THREE.Bone()
    rightShoulder.name = 'boots_right_shoulder'
    rightShoulder.position.set(-0.222, -0.02, 0.065)
    rightShoulder.rotation.order = 'YXZ'
    chest.add(rightShoulder)

    const rightElbow = new THREE.Bone()
    rightElbow.name = 'boots_right_elbow'
    rightElbow.position.set(-0.02, -0.10, 0.14)
    rightShoulder.add(rightElbow)

    const tailBase = new THREE.Bone()
    tailBase.name = 'boots_tail_base'
    tailBase.position.set(0, 0.04, -0.22)
    root.add(tailBase)

    const tailMid = new THREE.Bone()
    tailMid.name = 'boots_tail_mid'
    tailMid.position.set(0, 0.22, -0.33)
    tailBase.add(tailMid)

    const tailTip = new THREE.Bone()
    tailTip.name = 'boots_tail_tip'
    tailTip.position.set(0, 0.26, -0.06)
    tailMid.add(tailTip)

    const leftHip = new THREE.Bone()
    leftHip.name = 'boots_left_hip'
    leftHip.position.set(0.145, 0.075, 0.11)
    root.add(leftHip)

    const leftAnkle = new THREE.Bone()
    leftAnkle.name = 'boots_left_ankle'
    leftAnkle.position.set(0.025, -0.075, 0.21)
    leftHip.add(leftAnkle)

    const rightHip = new THREE.Bone()
    rightHip.name = 'boots_right_hip'
    rightHip.position.set(-0.145, 0.075, 0.11)
    root.add(rightHip)

    const rightAnkle = new THREE.Bone()
    rightAnkle.name = 'boots_right_ankle'
    rightAnkle.position.set(-0.025, -0.075, 0.21)
    rightHip.add(rightAnkle)

    const bones: THREE.Bone[] = []
    bones[BOOTS_BONE_INDEX.root] = root
    bones[BOOTS_BONE_INDEX.spine] = spine
    bones[BOOTS_BONE_INDEX.chest] = chest
    bones[BOOTS_BONE_INDEX.head] = head
    bones[BOOTS_BONE_INDEX.leftEar] = leftEar
    bones[BOOTS_BONE_INDEX.rightEar] = rightEar
    bones[BOOTS_BONE_INDEX.leftShoulder] = leftShoulder
    bones[BOOTS_BONE_INDEX.leftElbow] = leftElbow
    bones[BOOTS_BONE_INDEX.rightShoulder] = rightShoulder
    bones[BOOTS_BONE_INDEX.rightElbow] = rightElbow
    bones[BOOTS_BONE_INDEX.tailBase] = tailBase
    bones[BOOTS_BONE_INDEX.tailMid] = tailMid
    bones[BOOTS_BONE_INDEX.tailTip] = tailTip
    bones[BOOTS_BONE_INDEX.leftHip] = leftHip
    bones[BOOTS_BONE_INDEX.leftAnkle] = leftAnkle
    bones[BOOTS_BONE_INDEX.rightHip] = rightHip
    bones[BOOTS_BONE_INDEX.rightAnkle] = rightAnkle

    const skeleton = new THREE.Skeleton(bones)
    return {
      skeleton,
      root,
      spine,
      chest,
      head,
      leftEar,
      rightEar,
      leftShoulder,
      leftElbow,
      rightShoulder,
      rightElbow,
      tailBase,
      tailMid,
      tailTip,
      leftHip,
      leftAnkle,
      rightHip,
      rightAnkle,
    }
  }

  // Pointed purple hoodie ears with crisp ink inner-ear triangles
  private buildEars({
    suitMat,
    inkMat,
    outlineMat,
  }: {
    readonly suitMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    const earGeo = this.trackGeo(buildCatEarGeometry())
    const innerEarGeo = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [-0.028, 0.03, 0.048],
          [0, 0.125, 0.032],
          [0.028, 0.03, 0.048],
        ],
        0.006,
        6,
      ),
    )

    for (const [bone, side] of [
      [this.rig.leftEar, 1],
      [this.rig.rightEar, -1],
    ] as const) {
      const ear = createInkMesh({ geometry: earGeo, material: suitMat, outlineMaterial: outlineMat })
      ear.rotation.z = -side * 0.24
      ear.rotation.x = 0.08
      const inner = new THREE.Mesh(innerEarGeo, inkMat)
      ear.add(inner)
      bone.add(ear)
    }
  }

  // Tall hood opening, cream cat face dome, chin ribbon bow, fierce diamond eyes, brows, nose/X-mouth, freckles, whiskers
  private buildFaceAndHood({
    paperMat,
    inkMat,
    whiteMat,
  }: {
    readonly paperMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly whiteMat: THREE.Material
  }): void {
    const head = this.rig.head

    // Cream cat-face dome filling the interior of the purple hood opening
    const faceCapGeo = this.trackGeo(buildHoodFaceCapGeometry())
    head.add(new THREE.Mesh(faceCapGeo, paperMat))

    // Tall hood opening ink border framing the cream cat face
    const hoodRimGeo = this.trackGeo(buildHoodOpeningGeometry())
    head.add(new THREE.Mesh(hoodRimGeo, inkMat))

    // Cute ribbon bow tied right under the chin at the bottom of the hood opening
    const bowGroup = new THREE.Group()
    const bowY = -0.156
    bowGroup.position.set(0, bowY, sampleHeadFaceZ(0, bowY, 0.014))
    const knot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.016, 8, 6)), inkMat)
    bowGroup.add(knot)
    for (const side of [-1, 1]) {
      const loopGeo = this.trackGeo(
        buildInkStrokeGeometry(
          [
            [0, 0, 0],
            [side * 0.042, 0.015, 0.012],
            [side * 0.044, -0.018, 0.008],
            [0, -0.004, 0],
          ],
          0.0068,
          10,
        ),
      )
      const tailGeo = this.trackGeo(
        buildInkStrokeGeometry(
          [
            [0, -0.006, 0],
            [side * 0.014, -0.034, 0.006],
            [side * 0.026, -0.062, 0.004],
          ],
          0.0062,
          6,
        ),
      )
      bowGroup.add(new THREE.Mesh(loopGeo, inkMat), new THREE.Mesh(tailGeo, inkMat))
    }
    head.add(bowGroup)

    // Boldly slanted trapezoid eyes with a crisp black triangle pupil matching the reference sketches
    const eyeOuterGeo = this.trackGeo(buildTrapezoidEyeGeometry(0.132, 0.104))
    const eyeScleraGeo = this.trackGeo(buildTrapezoidEyeGeometry(0.106, 0.080))
    const pupilGeo = this.trackGeo(buildTrianglePupilGeometry(0.086, 0.082))
    const sparkleGeo = this.trackGeo(buildSparkleGeometry(0.011))

    for (const side of [-1, 1]) {
      const eyeX = side * 0.104
      const eyeY = 0.012
      const eyeZ = sampleHeadFaceZ(eyeX, eyeY, 0.015)
      const eyeGroup = new THREE.Group()
      eyeGroup.position.set(eyeX, eyeY, eyeZ)
      eyeGroup.rotation.y = side * 0.28
      eyeGroup.scale.x = side

      const border = new THREE.Mesh(eyeOuterGeo, inkMat)
      const sclera = new THREE.Mesh(eyeScleraGeo, whiteMat)
      sclera.position.z = 0.003
      const pupil = new THREE.Mesh(pupilGeo, inkMat)
      pupil.position.set(0.002, 0.002, 0.006)
      const sparkleA = new THREE.Mesh(sparkleGeo, whiteMat)
      sparkleA.position.set(-0.008, 0.012, 0.009)

      eyeGroup.add(border, sclera, pupil, sparkleA)
      this.normalEyesGroup.add(eyeGroup)

      // Steeply slanted angry/determined eyebrow parallel to the trapezoid eye top edge
      const browGeo = this.trackGeo(
        buildInkStrokeGeometry(
          [
            [-0.056, 0.018, 0.008],
            [0.052, 0.092, 0.005],
          ],
          0.009,
          6,
        ),
      )
      const browMesh = new THREE.Mesh(browGeo, inkMat)
      const browPivot = side === 1 ? this.leftBrow : this.rightBrow
      browPivot.position.set(eyeX, eyeY, eyeZ + 0.004)
      browPivot.rotation.y = side * 0.28
      browPivot.scale.x = side
      browPivot.add(browMesh)
      head.add(browPivot)
    }
    head.add(this.normalEyesGroup)

    // Cartoon defeat grimace eyes (> <) hidden until defeated
    for (const side of [-1, 1]) {
      const zOuter = sampleHeadFaceZ(side * 0.145, 0.012, 0.012)
      const zInner = sampleHeadFaceZ(side * 0.058, 0.012, 0.014)
      const grimGeo = this.trackGeo(
        buildInkStrokeGeometry(
          [
            [side * 0.145, 0.046, zOuter],
            [side * 0.058, 0.012, zInner],
            [side * 0.145, -0.022, zOuter],
          ],
          0.010,
          6,
        ),
      )
      this.grimaceEyesGroup.add(new THREE.Mesh(grimGeo, inkMat))
    }
    this.grimaceEyesGroup.visible = false
    head.add(this.grimaceEyesGroup)

    // Tiny triangular cat nose + crisp X mouth
    const noseShape = new THREE.Shape()
    noseShape.moveTo(-0.022, 0.013)
    noseShape.lineTo(0.022, 0.013)
    noseShape.lineTo(0, -0.011)
    noseShape.closePath()
    const noseY = -0.02
    const noseZ = sampleHeadFaceZ(0, noseY, 0.016)
    const noseMesh = new THREE.Mesh(this.trackGeo(new THREE.ShapeGeometry(noseShape)), inkMat)
    noseMesh.position.set(0, noseY, noseZ)
    head.add(noseMesh)

    const mouthTopZ = sampleHeadFaceZ(0.022, -0.032, 0.016)
    const mouthBotZ = sampleHeadFaceZ(0.022, -0.072, 0.016)
    const mouthA = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [-0.022, -0.032, mouthTopZ],
          [0.022, -0.072, mouthBotZ],
        ],
        0.0068,
        4,
      ),
    )
    const mouthB = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [0.022, -0.032, mouthTopZ],
          [-0.022, -0.072, mouthBotZ],
        ],
        0.0068,
        4,
      ),
    )
    head.add(new THREE.Mesh(mouthA, inkMat), new THREE.Mesh(mouthB, inkMat))

    // Three cheek freckles + three long sweeping whiskers on each cheek
    const dotGeo = this.trackGeo(new THREE.SphereGeometry(0.0075, 6, 5))
    const freckleOffsets: readonly [number, number][] = [
      [0.118, -0.05],
      [0.144, -0.06],
      [0.128, -0.076],
    ]
    for (const side of [-1, 1]) {
      for (const [fx, fy] of freckleOffsets) {
        const dot = new THREE.Mesh(dotGeo, inkMat)
        dot.position.set(side * fx, fy, sampleHeadFaceZ(side * fx, fy, 0.013))
        head.add(dot)
      }

      const whiskerSpecs: readonly [number, number, number][] = [
        [-0.024, 0.022, 0.25],
        [-0.046, -0.006, 0.23],
        [-0.068, -0.038, 0.21],
      ]
      for (const [wy, tipDy, len] of whiskerSpecs) {
        const startX = side * 0.155
        const startZ = sampleHeadFaceZ(startX, wy, 0.013)
        const whiskerGeo = this.trackGeo(
          buildInkStrokeGeometry(
            [
              [startX, wy, startZ],
              [side * (0.155 + len * 0.55), wy + tipDy * 0.35, startZ - 0.022],
              [side * (0.155 + len), wy + tipDy, startZ - 0.068],
            ],
            0.0046,
            8,
          ),
        )
        head.add(new THREE.Mesh(whiskerGeo, inkMat))
      }
    }
  }

  // Purple bodysuit sleeve + cream 3-toed mitten paw + cel-shaded drumstick
  private buildArm({
    side,
    shoulder,
    elbow,
    suitMat,
    paperMat,
    inkMat,
    stickMat,
    outlineMat,
    stickOutlineMat,
  }: {
    readonly side: 1 | -1
    readonly shoulder: THREE.Bone
    readonly elbow: THREE.Bone
    readonly suitMat: THREE.Material
    readonly paperMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly stickMat: THREE.Material
    readonly outlineMat: THREE.Material
    readonly stickOutlineMat: THREE.Material
  }): void {
    // Upper arm purple bodysuit sleeve from shoulder toward elbow
    const upperGeo = this.trackGeo(new THREE.CapsuleGeometry(0.068, 0.11, 6, 10))
    upperGeo.rotateX(Math.PI / 2)
    const upper = createInkMesh({ geometry: upperGeo, material: suitMat, outlineMaterial: outlineMat })
    upper.position.set(side * 0.01, -0.05, 0.07)
    upper.rotation.x = 0.52
    shoulder.add(upper)

    // Rounded mitten paw attached to elbow
    const pawGeo = this.trackGeo(new THREE.SphereGeometry(0.074, 12, 10))
    pawGeo.scale(0.95, 0.85, 1.12)
    const paw = createInkMesh({ geometry: pawGeo, material: paperMat, outlineMaterial: outlineMat })
    paw.position.set(0, -0.01, 0.06)
    elbow.add(paw)

    // Two crisp ink toe/claw notches on the front of each mitten paw (matches sketches)
    for (const notchOff of [-0.024, 0.022]) {
      const notchGeo = this.trackGeo(
        buildInkStrokeGeometry(
          [
            [notchOff, -0.022, 0.132],
            [notchOff, 0.014, 0.136],
          ],
          0.0045,
          4,
        ),
      )
      elbow.add(new THREE.Mesh(notchGeo, inkMat))
    }

    // Cel-shaded wooden drumstick extending forward from the mitten paw
    const stickShaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.017, 0.48, 8))
    stickShaftGeo.rotateX(Math.PI / 2)
    const stick = createInkMesh({
      geometry: stickShaftGeo,
      material: stickMat,
      outlineMaterial: stickOutlineMat,
    })
    stick.position.set(-side * 0.01, 0.01, 0.26)
    const tipGeo = this.trackGeo(new THREE.SphereGeometry(0.022, 8, 6))
    const tip = createInkMesh({
      geometry: tipGeo,
      material: stickMat,
      outlineMaterial: stickOutlineMat,
    })
    tip.position.set(-side * 0.01, 0.01, 0.50)
    elbow.add(stick, tip)
  }

  // Purple bodysuit thigh + brown cuffed boot with crisp black trim and sole
  private buildSeatedBoot({
    side,
    hip,
    ankle,
    suitMat,
    bootMat,
    soleMat,
    inkMat,
    outlineMat,
  }: {
    readonly side: 1 | -1
    readonly hip: THREE.Bone
    readonly ankle: THREE.Bone
    readonly suitMat: THREE.Material
    readonly bootMat: THREE.Material
    readonly soleMat: THREE.Material
    readonly inkMat: THREE.Material
    readonly outlineMat: THREE.Material
  }): void {
    // Thick, muscular seated purple feline haunch/thigh + shin tucking cleanly into the boot cuff
    const thighGeo = this.trackGeo(buildFelineThighGeometry())
    const thigh = createInkMesh({ geometry: thighGeo, material: suitMat, outlineMaterial: outlineMat })
    thigh.position.set(side * 0.012, -0.012, 0.095)
    thigh.rotation.x = 0.28
    hip.add(thigh)

    const shinGeo = this.trackGeo(new THREE.CapsuleGeometry(0.076, 0.095, 6, 12))
    const shin = createInkMesh({ geometry: shinGeo, material: suitMat, outlineMaterial: outlineMat })
    shin.position.set(0, 0.015, 0.022)
    shin.rotation.x = -0.18
    ankle.add(shin)

    // Boot assembly attached to ankle bone with soft, slouchy leather cuff wrapping around the leg
    const bootGroup = new THREE.Group()
    bootGroup.position.set(0, -0.072, 0.04)
    ankle.add(bootGroup)

    // Dark interior recess inside the cuff so the leg visibly tucks inside the boot opening
    const recessGeo = this.trackGeo(new THREE.CircleGeometry(0.092, 16))
    recessGeo.rotateX(-Math.PI / 2)
    const recess = new THREE.Mesh(recessGeo, inkMat)
    recess.position.set(0, 0.105, -0.005)
    recess.rotation.x = -0.16
    bootGroup.add(recess)

    // Soft, slightly slouchy fold-over leather cuff tilted gently toward the leg + black trim rings
    const cuffGroup = new THREE.Group()
    cuffGroup.position.set(0, 0.078, -0.004)
    cuffGroup.rotation.x = -0.16
    bootGroup.add(cuffGroup)

    const cuffGeo = this.trackGeo(buildBootCuffGeometry())
    const cuff = createInkMesh({ geometry: cuffGeo, material: bootMat, outlineMaterial: outlineMat })
    const topTrimGeo = this.trackGeo(buildBootTrimRingGeometry('top'))
    const bottomTrimGeo = this.trackGeo(buildBootTrimRingGeometry('bottom'))
    cuffGroup.add(cuff, new THREE.Mesh(topTrimGeo, inkMat), new THREE.Mesh(bottomTrimGeo, inkMat))

    // Subtle V-V-V cuff fold ticks along the front rim of the cuff (from Sketch 1 & 3)
    const tickGeo = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [-0.036, 0.044, 0.118],
          [-0.020, 0.018, 0.123],
          [-0.004, 0.046, 0.125],
          [0.012, 0.018, 0.123],
          [0.028, 0.044, 0.119],
        ],
        0.0042,
        8,
      ),
    )
    cuffGroup.add(new THREE.Mesh(tickGeo, inkMat))

    // Soft, gently creased leather boot shaft (smooth silhouette, no sharp cylinder edges)
    const shaftGeo = this.trackGeo(buildBootShaftGeometry())
    const shaft = createInkMesh({ geometry: shaftGeo, material: bootMat, outlineMaterial: outlineMat })
    shaft.position.set(0, -0.018, 0.004)
    bootGroup.add(shaft)

    // Signature 'X' ink stitch mark on the front of the boot shaft (from Sketch 1)
    const xStrokeA = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [-0.024, 0.012, 0.104],
          [0.024, -0.028, 0.108],
        ],
        0.0052,
        4,
      ),
    )
    const xStrokeB = this.trackGeo(
      buildInkStrokeGeometry(
        [
          [0.024, 0.012, 0.104],
          [-0.024, -0.028, 0.108],
        ],
        0.0052,
        4,
      ),
    )
    bootGroup.add(new THREE.Mesh(xStrokeA, inkMat), new THREE.Mesh(xStrokeB, inkMat))

    // Big bulbous rounded toe box sticking forward
    const toeGeo = this.trackGeo(new THREE.SphereGeometry(0.112, 16, 12))
    toeGeo.scale(0.98, 0.78, 1.32)
    const toe = createInkMesh({ geometry: toeGeo, material: bootMat, outlineMaterial: outlineMat })
    toe.position.set(0, -0.070, 0.088)
    bootGroup.add(toe)

    // Smooth beveled thick black boot sole
    const soleGeo = this.trackGeo(buildBootSoleGeometry())
    const sole = createInkMesh({ geometry: soleGeo, material: soleMat, outlineMaterial: outlineMat })
    sole.position.set(0, -0.132, 0.064)
    bootGroup.add(sole)
  }

  // Configure snare and hi-hat strike targets in BootsCat3D.group local space for exact stick contact
  setDrumTargets(targets: BootsDrumTargets): void {
    this.drumTargets = {
      snareTarget: targets.snareTarget.clone(),
      hatTarget: targets.hatTarget.clone(),
    }
  }

  // Return the current 3D drumstick tip position in BootsCat3D.group local space
  getStickTipLocalPosition(side: 'left' | 'right'): THREE.Vector3 {
    const elbow = side === 'left' ? this.rig.leftElbow : this.rig.rightElbow
    const tipOffset = side === 'left' ? LEFT_STICK_TIP_LOCAL : RIGHT_STICK_TIP_LOCAL
    this.group.updateMatrixWorld(true)
    const tipWorld = tipOffset.clone().applyMatrix4(elbow.matrixWorld)
    return this.group.worldToLocal(tipWorld)
  }

  // Analytically solve shoulder (YXZ) and elbow (X) rotations so the drumstick tip hits targetInChest
  private aimArmToTarget({
    shoulder,
    elbow,
    tipOffset,
    targetInChest,
  }: {
    readonly shoulder: THREE.Bone
    readonly elbow: THREE.Bone
    readonly tipOffset: THREE.Vector3
    readonly targetInChest: THREE.Vector3
  }): void {
    const vx = targetInChest.x - shoulder.position.x
    const vy = targetInChest.y - shoulder.position.y
    const vz = targetInChest.z - shoulder.position.z

    // Account for constant lateral X offset of elbow + stick tip in the yawed arm plane
    const qx = elbow.position.x + tipOffset.x
    const horizSq = vx * vx + vz * vz
    const qz = Math.sqrt(Math.max(0.0001, horizSq - qx * qx))
    const shoulderYaw = Math.atan2(vx, vz) - Math.atan2(qx, qz)

    // 2-link planar IK in the (Z, Y) plane with natural downward-dipping elbow
    const l1 = Math.hypot(elbow.position.z, elbow.position.y)
    const l2 = Math.hypot(tipOffset.z, tipOffset.y)
    const minDist = Math.abs(l2 - l1) + 0.005
    const maxDist = l1 + l2 - 0.005
    const dist = Math.min(maxDist, Math.max(minDist, Math.hypot(qz, vy)))

    const targetPitch = Math.atan2(-vy, qz)
    const cosA = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    const cosB = Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2)))
    const angleA = Math.acos(cosA)
    const angleB = Math.acos(cosB)

    const pitch1Base = Math.atan2(-elbow.position.y, elbow.position.z)
    const pitch2Base = Math.atan2(-tipOffset.y, tipOffset.z)
    const upperPitch = targetPitch + angleA
    const bendPitch = -(Math.PI - angleB)

    shoulder.rotation.set(upperPitch - pitch1Base, shoulderYaw, 0)
    elbow.rotation.set(bendPitch + pitch1Base - pitch2Base, 0, 0)
  }

  // Drive Boots's skeleton bones in real time from beat groove and boss drum hits
  update({ rawBeat, kickHit, snareHit, hatHit, defeatGrimace = false }: BootsAnimationParams): void {
    const groovePhase = rawBeat * Math.PI * 2
    const grooveBob = Math.sin(groovePhase)
    const grooveSway = Math.cos(groovePhase * 0.5)

    // Subtle seated torso groove and lean into drum strikes
    this.rig.root.position.y = 0.08 + grooveBob * 0.018
    this.rig.spine.rotation.x = 0.06 + (snareHit + kickHit) * 0.08
    this.rig.spine.rotation.z = grooveSway * 0.045
    this.rig.chest.rotation.x = 0.04 + snareHit * 0.06
    this.rig.chest.rotation.y = (hatHit - snareHit) * 0.08

    // Head bobs with the beat and nods sharply on kick/snare accents
    this.rig.head.rotation.x = 0.05 + grooveBob * 0.06 + kickHit * 0.10
    this.rig.head.rotation.y = grooveSway * 0.07
    this.rig.head.rotation.z = -grooveSway * 0.05

    // Expressive ear twitches on hi-hat and snare hits
    this.rig.leftEar.rotation.z = -0.04 - hatHit * 0.18 + Math.sin(groovePhase * 2) * 0.03
    this.rig.rightEar.rotation.z = 0.04 + snareHit * 0.18 - Math.sin(groovePhase * 2) * 0.03

    // Left arm strikes the hi-hat / right arm strikes the snare using exact target IK when configured
    if (this.drumTargets) {
      this.rig.root.updateMatrix()
      this.rig.spine.updateMatrix()
      this.rig.chest.updateMatrix()
      this.chestMatrix
        .copy(this.rig.root.matrix)
        .multiply(this.rig.spine.matrix)
        .multiply(this.rig.chest.matrix)
      this.chestInvMatrix.copy(this.chestMatrix).invert()

      // Left stick rebounds above hi-hat at rest and lands directly on the cymbal bow at hatHit = 1
      const hatStrike = Math.pow(Math.min(1, Math.max(0, hatHit)), 0.7)
      const hatLift = (1 - hatStrike) * (0.18 + grooveBob * 0.02)
      this.ikTargetLocal.copy(this.drumTargets.hatTarget)
      this.ikTargetLocal.y += hatLift
      this.ikTargetChest.copy(this.ikTargetLocal).applyMatrix4(this.chestInvMatrix)
      this.aimArmToTarget({
        shoulder: this.rig.leftShoulder,
        elbow: this.rig.leftElbow,
        tipOffset: LEFT_STICK_TIP_LOCAL,
        targetInChest: this.ikTargetChest,
      })

      // Right stick rebounds above snare at rest and lands directly on the snare head at snareHit = 1
      const snareStrike = Math.pow(Math.min(1, Math.max(0, snareHit)), 0.7)
      const snareLift = (1 - snareStrike) * (0.22 + grooveBob * 0.02)
      this.ikTargetLocal.copy(this.drumTargets.snareTarget)
      this.ikTargetLocal.y += snareLift
      this.ikTargetChest.copy(this.ikTargetLocal).applyMatrix4(this.chestInvMatrix)
      this.aimArmToTarget({
        shoulder: this.rig.rightShoulder,
        elbow: this.rig.rightElbow,
        tipOffset: RIGHT_STICK_TIP_LOCAL,
        targetInChest: this.ikTargetChest,
      })
    } else {
      this.rig.leftShoulder.rotation.set(-0.22 + hatHit * 0.42, -0.18, 0.12)
      this.rig.leftElbow.rotation.set(-0.18 + hatHit * 0.52, -0.06, 0)

      this.rig.rightShoulder.rotation.set(-0.20 + snareHit * 0.46, 0.22, -0.12)
      this.rig.rightElbow.rotation.set(-0.16 + snareHit * 0.56, 0.08, 0)
    }

    // Seated legs: right boot stomps down onto the kick pedal, left boot taps on the hi-hat pedal
    this.rig.rightHip.rotation.set(0.18 + kickHit * 0.22, -0.14, 0)
    this.rig.rightAnkle.rotation.set(-0.22 + kickHit * 0.36, 0, 0)

    this.rig.leftHip.rotation.set(0.22 + hatHit * 0.08, 0.16, 0)
    this.rig.leftAnkle.rotation.set(-0.26 + hatHit * 0.14, 0, 0)

    // Swishing striped tail waves smoothly across all 3 tail bones
    const tailWave = Math.sin(groovePhase)
    const tailLag = Math.sin(groovePhase - 0.7)
    this.rig.tailBase.rotation.set(0.04 + kickHit * 0.1, tailWave * 0.16, tailWave * 0.12)
    this.rig.tailMid.rotation.set(0.06, tailLag * 0.2, tailLag * 0.16)
    this.rig.tailTip.rotation.set(0.08, Math.sin(groovePhase - 1.3) * 0.22, 0)

    // Toggle normal fierce eyes vs cartoon defeat grimace
    this.normalEyesGroup.visible = !defeatGrimace
    this.grimaceEyesGroup.visible = defeatGrimace
    const browPress = (kickHit + snareHit) * 0.08
    this.leftBrow.rotation.z = -browPress
    this.rightBrow.rotation.z = browPress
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
