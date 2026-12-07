import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BootsCat3D } from './bootsCat3d'
import { BOOTS_BONE_INDEX, buildBootsBodyGeometry, buildBootsTailGeometry } from './bootsCatGeometry'
import { CelMaterialCache } from './celMaterial'
import { DRUM_KIT_LAYOUT, DrumKit3D } from './drumKit3d'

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

  it('lands drumstick tips on the hi-hat and snare strike targets on hit and lifts them at rest', () => {
    const rigRoot = new THREE.Group()
    const materials = new CelMaterialCache()
    const drumKit = new DrumKit3D(materials)
    const boots = new BootsCat3D()
    boots.group.position.set(0.48, 0.73, 0.04)
    boots.group.rotation.y = -Math.PI / 2 + 0.34
    boots.group.scale.setScalar(1.04)
    rigRoot.add(drumKit.group, boots.group)
    rigRoot.updateMatrixWorld(true)

    // Convert rig-space drum targets into Boots's local space (matching BossRig3D)
    const bootsInv = boots.group.matrixWorld.clone().invert()
    const snareTarget = DRUM_KIT_LAYOUT.snareStrikeTarget.clone().applyMatrix4(bootsInv)
    const hatTarget = DRUM_KIT_LAYOUT.hatStrikeTarget.clone().applyMatrix4(bootsInv)
    boots.setDrumTargets({ snareTarget, hatTarget })

    // At rest (hit = 0), both sticks hover cleanly above their respective drums
    boots.update({ rawBeat: 0, kickHit: 0, snareHit: 0, hatHit: 0 })
    const restLeftTip = boots.getStickTipLocalPosition('left')
    const restRightTip = boots.getStickTipLocalPosition('right')
    expect(restLeftTip.y).toBeGreaterThan(hatTarget.y + 0.14)
    expect(restRightTip.y).toBeGreaterThan(snareTarget.y + 0.18)

    // On full hit (hit = 1), each drumstick tip lands directly on the drum surface
    boots.update({ rawBeat: 0.25, kickHit: 0, snareHit: 1, hatHit: 1 })
    drumKit.update({ kickHit: 0, snareHit: 1, hatHit: 1 })
    const hitLeftTip = boots.getStickTipLocalPosition('left')
    const hitRightTip = boots.getStickTipLocalPosition('right')
    expect(hitLeftTip.distanceTo(hatTarget)).toBeLessThan(0.005)
    expect(hitRightTip.distanceTo(snareTarget)).toBeLessThan(0.005)

    drumKit.dispose()
    boots.dispose()
    materials.dispose()
  })
})
