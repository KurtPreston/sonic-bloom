import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BootsCat3D } from './bootsCat3d'
import { BOOTS_BONE_INDEX, buildBootsBodyGeometry, buildBootsTailGeometry } from './bootsCatGeometry'

describe('BootsCat3D', () => {
  it('constructs a 17-bone articulated skeleton and binds skinned meshes cleanly', () => {
    const boots = new BootsCat3D()
    expect(boots.rig.skeleton.bones).toHaveLength(Object.keys(BOOTS_BONE_INDEX).length)
    expect(boots.rig.root.name).toBe('boots_root')
    expect(boots.rig.head.parent).toBe(boots.rig.chest)
    expect(boots.rig.rightAnkle.parent).toBe(boots.rig.rightHip)
    expect(boots.rig.tailTip.parent).toBe(boots.rig.tailMid)

    let skinnedCount = 0
    boots.group.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh) {
        skinnedCount += 1
        expect(obj.skeleton).toBe(boots.rig.skeleton)
      }
    })
    // Body + body outline + tail + tail outline + 3 tail stripes
    expect(skinnedCount).toBeGreaterThanOrEqual(7)

    boots.dispose()
  })

  it('normalizes skin weights to 1.0 across body and tail vertices', () => {
    const bodyGeo = buildBootsBodyGeometry()
    const { tailGeo } = buildBootsTailGeometry()

    for (const geo of [bodyGeo, tailGeo]) {
      const weights = geo.attributes.skinWeight as THREE.BufferAttribute
      expect(weights).toBeDefined()
      for (let i = 0; i < weights.count; i += 1) {
        const sum =
          weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)
        expect(sum).toBeCloseTo(1, 4)
      }
      geo.dispose()
    }
  })

  it('animates stomping boot, drumsticks, and tail in response to drum hits', () => {
    const boots = new BootsCat3D()
    boots.update({ rawBeat: 0, kickHit: 0, snareHit: 0, hatHit: 0 })
    const restRightAnkleX = boots.rig.rightAnkle.rotation.x
    const restRightElbowX = boots.rig.rightElbow.rotation.x
    const restLeftElbowX = boots.rig.leftElbow.rotation.x

    boots.update({ rawBeat: 0.25, kickHit: 1, snareHit: 1, hatHit: 1 })
    expect(boots.rig.rightAnkle.rotation.x).toBeGreaterThan(restRightAnkleX)
    expect(boots.rig.rightElbow.rotation.x).toBeGreaterThan(restRightElbowX)
    expect(boots.rig.leftElbow.rotation.x).toBeGreaterThan(restLeftElbowX)
    expect(Math.abs(boots.rig.tailBase.rotation.y)).toBeGreaterThan(0.05)

    boots.dispose()
  })
})
