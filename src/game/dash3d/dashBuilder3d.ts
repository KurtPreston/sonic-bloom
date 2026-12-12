import * as THREE from 'three'
import type { DashSession } from '../dash'
import { CelMaterialCache, createCelMesh } from '../traversal3d/celMaterial'
import { STORYBOOK_INK } from '../traversal3d/inkCelMaterial'
import { BUILDER_WAMDAG_PALETTE, Wamdag3D } from '../traversal3d/wamdag3d'

export const DASH_WORLD_UNITS_PER_BEAT = 1.45

// Convert a beat coordinate relative to the Runner's current beat into world X
export function dashBeatToWorldX(beat: number, localBeat: number): number {
  return (beat - localBeat) * DASH_WORLD_UNITS_PER_BEAT
}

// Coral/peach Builder Wamdag hovering ahead of the Runner and swooping in to slap down springboards
export class DashBuilder3D {
  private readonly root = new THREE.Group()
  private readonly wamdag = new Wamdag3D({ palette: BUILDER_WAMDAG_PALETTE })
  private readonly heldBlock: THREE.Mesh
  private readonly geometries: THREE.BufferGeometry[] = []

  private currentX = 1.6
  private currentY = 2.0

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.root.name = 'dash-builder-wamdag'
    parent.add(this.root)

    // Face slightly back toward the Runner & camera so the two Wamdags feel like a duo
    this.wamdag.group.rotation.y = -Math.PI / 2 + 0.35
    this.wamdag.group.scale.setScalar(0.92)
    this.root.add(this.wamdag.group)

    // Mini glowing springboard cube carried by the Builder Wamdag
    const blockGeo = new THREE.BoxGeometry(0.28, 0.14, 0.24)
    this.geometries.push(blockGeo)
    this.heldBlock = createCelMesh({
      geometry: blockGeo,
      material: materials.getToon({
        color: '#34d399',
        emissive: '#10b981',
        emissiveIntensity: 0.35,
      }),
      outlineMaterial: materials.getOutline(STORYBOOK_INK),
    })
    this.heldBlock.position.set(-0.28, 0.34, 0.18)
    this.root.add(this.heldBlock)
  }

  // Smoothly hover near the next outline, then swoop in to slap a block down on every melody note
  update({
    session,
    localBeat,
    dtSec,
  }: {
    readonly session: DashSession
    readonly localBeat: number
    readonly dtSec: number
  }): void {
    const pose = session.getBuilderPose()
    const placing = pose.placeAgeSec < pose.placeDurationSec
    const placeT = placing ? pose.placeAgeSec / Math.max(0.01, pose.placeDurationSec) : 1

    // Pick next upcoming outline as idle hover anchor
    const nextOutline = session.getOutlines().find((o) => o.status === 'upcoming')
    let desiredX = 1.4
    let desiredY = session.getRunnerY(localBeat) + 0.75

    if (placing) {
      const targetX = dashBeatToWorldX(pose.targetBeat, localBeat)
      const swoop = Math.sin(placeT * Math.PI)
      desiredX = targetX + 0.25 * (1 - swoop)
      desiredY = pose.targetY + 0.18 + (1 - swoop) * 0.45
    } else if (nextOutline) {
      const aheadX = dashBeatToWorldX(nextOutline.beat, localBeat)
      desiredX = THREE.MathUtils.clamp(aheadX + 0.35, 0.7, 3.2)
      desiredY = nextOutline.y + 0.65
    }

    const follow = Math.min(1, dtSec * (placing ? 22 : 8))
    this.currentX = THREE.MathUtils.lerp(this.currentX, desiredX, follow)
    this.currentY = THREE.MathUtils.lerp(this.currentY, desiredY, follow)

    const hoverBob = Math.sin(session.clockSec * 5.2) * 0.08
    this.root.position.set(this.currentX, this.currentY + hoverBob, -0.35)
    this.root.rotation.z = placing ? Math.sin(placeT * Math.PI) * 0.22 : hoverBob * 0.4

    // Hide held cube briefly right at the slap moment so it looks placed into the world
    this.heldBlock.visible = !placing || placeT > 0.55
    const errantWince =
      placing &&
      pose.lastStatus !== null &&
      pose.lastStatus !== 'matched'

    this.wamdag.update({
      stride: Math.sin(session.clockSec * 4.5) * 0.4,
      jumpProgress: placing ? placeT : null,
      punchProgress: null,
      umbrellaActive: false,
      wince: errantWince,
    })
  }

  dispose(): void {
    this.wamdag.dispose()
    for (const geo of this.geometries) {
      geo.dispose()
    }
  }
}
