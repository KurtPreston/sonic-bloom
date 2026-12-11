import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Wamdag3D } from './wamdag3d'
import { WAMDAG_BONE_INDEX, buildWamdagBodyGeometry } from './wamdagGeometry'

describe('Wamdag3D', () => {
  it('constructs an 11-bone articulated skeleton and binds skinned body + outline meshes', () => {
    const wamdag = new Wamdag3D()
    expect(wamdag.rig.skeleton.bones).toHaveLength(Object.keys(WAMDAG_BONE_INDEX).length)
    expect(wamdag.rig.root.name).toBe('wamdag_root')
    expect(wamdag.rig.head.parent).toBe(wamdag.rig.chest)
    expect(wamdag.rig.leftEar.parent).toBe(wamdag.rig.head)
    expect(wamdag.rig.leftArm.parent).toBe(wamdag.rig.chest)
    expect(wamdag.rig.tail.parent).toBe(wamdag.rig.root)

    let skinnedCount = 0
    wamdag.group.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) {
        skinnedCount += 1
        expect(obj.skeleton).toBe(wamdag.rig.skeleton)
      }
    })
    // Pajama onesie body + BackSide ink outline
    expect(skinnedCount).toBe(2)

    wamdag.dispose()
  })

  it('normalizes skin weights to 1.0 across all onesie body vertices', () => {
    const bodyGeo = buildWamdagBodyGeometry()
    const weights = bodyGeo.attributes.skinWeight as THREE.BufferAttribute
    expect(weights).toBeDefined()
    for (let i = 0; i < weights.count; i += 1) {
      const sum =
        weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)
      expect(sum).toBeCloseTo(1, 4)
    }
    bodyGeo.dispose()
  })

  it('animates arms, feet, tail, and ears across running, jumping, and wince states', () => {
    const wamdag = new Wamdag3D()
    wamdag.update({
      stride: 0,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: false,
      wince: false,
    })
    const restLeftArmX = wamdag.rig.leftArm.rotation.x
    const restLeftFootX = wamdag.rig.leftFoot.rotation.x

    // Mid-stride running animates feet, arms, and tail
    wamdag.update({
      stride: 1,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: false,
      wince: false,
    })
    expect(wamdag.rig.leftFoot.rotation.x).toBeGreaterThan(restLeftFootX)
    expect(wamdag.rig.rightFoot.rotation.x).toBeLessThan(restLeftFootX)
    expect(Math.abs(wamdag.rig.tail.rotation.y)).toBeGreaterThan(0.1)

    // Mid-jump lifts both stubby arms upward
    wamdag.update({
      stride: 0,
      jumpProgress: 0.5,
      punchProgress: null,
      umbrellaActive: false,
      wince: false,
    })
    expect(wamdag.rig.leftArm.rotation.x).toBeLessThan(restLeftArmX - 0.3)
    expect(wamdag.rig.rightArm.rotation.x).toBeLessThan(restLeftArmX - 0.3)

    // Umbrella raises the near (right) arm so it reads clearly from the side camera
    wamdag.update({
      stride: 0,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: true,
      wince: false,
    })
    expect(wamdag.rig.rightArm.rotation.x).toBeLessThan(restLeftArmX - 0.5)
    expect(wamdag.rig.leftArm.rotation.x).toBeCloseTo(0, 4)

    // Wince tilts spine/head forward and folds ears back
    wamdag.update({
      stride: 0,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: false,
      wince: true,
    })
    expect(wamdag.rig.spine.rotation.x).toBeGreaterThan(0.1)
    expect(wamdag.rig.head.rotation.x).toBeGreaterThan(0.03)
    expect(wamdag.rig.leftEar.rotation.x).toBeLessThan(-0.1)

    wamdag.dispose()
  })
})
