import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { DashSession } from '../dash'
import { CelMaterialCache, createCelMesh } from '../traversal3d/celMaterial'
import { STORYBOOK_INK } from '../traversal3d/inkCelMaterial'
import { SpriteLabelPool } from '../traversal3d/spriteLabels'
import { dashBeatToWorldX, DASH_WORLD_UNITS_PER_BEAT } from './dashBuilder3d'

const VISIBLE_BEATS_BACK = 3.5
const VISIBLE_BEATS_AHEAD = 8.5
const SPIKE_HEIGHT = 0.5
const HAZARD_BLOCK_HEIGHT = 3.6
const PLATFORM_BODY_HEIGHT = 3.4
const PLATFORM_DECK_HEIGHT = 0.16
const PLATFORM_GAP_BEATS = 0.38

// Deterministic outward burst trajectories for shattered purple nasty dome shards
const NASTY_SHARD_TRAJECTORIES = [
  { vx: 2.3, vy: 1.5, vz: 0.7, rx: 8, ry: 6, rz: 9 },
  { vx: 1.8, vy: 2.2, vz: -0.6, rx: -7, ry: 9, rz: 5 },
  { vx: 2.7, vy: 0.5, vz: 0.9, rx: 6, ry: -8, rz: -7 },
  { vx: 1.2, vy: 1.9, vz: 0.4, rx: -9, ry: -6, rz: 8 },
  { vx: 2.1, vy: -0.3, vz: -0.8, rx: 7, ry: 7, rz: -9 },
  { vx: 0.9, vy: 1.1, vz: -0.5, rx: -6, ry: 8, rz: 6 },
] as const

interface ShatterableNastyPoolItem {
  readonly group: THREE.Group
  readonly intact: THREE.Mesh
  readonly shards: readonly THREE.Mesh[]
}

// Pooled 3D Dash course: runway platforms, spike-bearing terrain, springboard outlines, and drum threats
export class DashWorld3D {
  private readonly group = new THREE.Group()
  private readonly materials: CelMaterialCache
  private readonly outlineMat: THREE.MeshBasicMaterial

  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly ownedMaterials: THREE.Material[] = []

  private readonly spikeGeo: THREE.ConeGeometry
  private readonly hazardBlockGeo: THREE.BoxGeometry
  private readonly hazardTrimGeo: THREE.BoxGeometry
  private readonly platformBodyGeo: THREE.BoxGeometry
  private readonly platformDeckGeo: THREE.BoxGeometry
  private readonly springPadGeo: THREE.BoxGeometry
  private readonly springCoilGeo: THREE.CylinderGeometry
  private readonly outlineEdgesGeo: THREE.EdgesGeometry
  private readonly wallGeo: THREE.BoxGeometry
  private readonly nastyGeo: THREE.DodecahedronGeometry
  private readonly nastyShardGeo: THREE.TetrahedronGeometry
  private readonly fallingGeo: THREE.OctahedronGeometry

  private readonly launchPlatform: THREE.Group
  private readonly landingPlatform: THREE.Group
  private readonly floorHazardGroups: THREE.Group[] = []
  private readonly ceilingHazardGroups: THREE.Group[] = []
  private readonly outlineBoxes: THREE.LineSegments[] = []
  private readonly springGroups: THREE.Group[] = []
  private readonly wallMeshes: THREE.Mesh[] = []
  private readonly nastyItems: ShatterableNastyPoolItem[] = []
  private readonly fallingMeshes: THREE.Mesh[] = []

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.group.name = 'dash-world-3d'
    parent.add(this.group)
    this.materials = materials
    this.outlineMat = materials.getOutline(STORYBOOK_INK)

    // Shared cel geometries
    this.spikeGeo = this.trackGeo(new THREE.ConeGeometry(0.2, SPIKE_HEIGHT, 4))
    this.hazardBlockGeo = this.trackGeo(new THREE.BoxGeometry(1, HAZARD_BLOCK_HEIGHT, 0.96))
    this.hazardTrimGeo = this.trackGeo(new THREE.BoxGeometry(1, 0.1, 1.02))
    this.platformBodyGeo = this.trackGeo(new THREE.BoxGeometry(1, PLATFORM_BODY_HEIGHT, 1.04))
    this.platformDeckGeo = this.trackGeo(new THREE.BoxGeometry(1, PLATFORM_DECK_HEIGHT, 1.12))
    this.springPadGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.16, 0.65))
    this.springCoilGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 0.24, 10))
    const boxForEdges = this.trackGeo(new THREE.BoxGeometry(0.98, 0.2, 0.68))
    this.outlineEdgesGeo = this.trackGeo(new THREE.EdgesGeometry(boxForEdges))
    this.wallGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 1.05, 0.72))
    this.nastyGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.34, 0))
    this.nastyShardGeo = this.trackGeo(new THREE.TetrahedronGeometry(0.16, 0))
    this.fallingGeo = this.trackGeo(new THREE.OctahedronGeometry(0.28, 0))

    // Solid launch & landing platforms so the Runner Wamdag stands on real ground before/after springboards
    this.launchPlatform = this.createRunwayPlatform('dash-launch-platform')
    this.landingPlatform = this.createRunwayPlatform('dash-landing-platform')
    this.group.add(this.launchPlatform, this.landingPlatform)

    // Subtle dark backdrop runway plane far below for depth
    const pitGeo = this.trackGeo(new THREE.PlaneGeometry(40, 12))
    pitGeo.rotateX(-Math.PI / 2)
    const pitMesh = new THREE.Mesh(
      pitGeo,
      materials.getToon({ color: '#0b1120' }),
    )
    pitMesh.position.set(2, -1.8, 0)
    this.group.add(pitMesh)
  }

  // Create a unit-width cel-shaded platform whose top surface lies at local y = 0
  private createRunwayPlatform(name: string): THREE.Group {
    const group = new THREE.Group()
    group.name = name

    const deck = createCelMesh({
      geometry: this.platformDeckGeo,
      material: this.materials.getToon({
        color: '#2dd4bf',
        emissive: '#0f766e',
        emissiveIntensity: 0.2,
      }),
      outlineMaterial: this.outlineMat,
      outlineScale: 1.02,
    })
    deck.position.y = -PLATFORM_DECK_HEIGHT * 0.5

    const body = createCelMesh({
      geometry: this.platformBodyGeo,
      material: this.materials.getToon({ color: '#1e293b' }),
      outlineMaterial: this.outlineMat,
      outlineScale: 1.01,
    })
    body.position.y = -PLATFORM_DECK_HEIGHT - PLATFORM_BODY_HEIGHT * 0.5

    group.add(deck, body)
    return group
  }

  // Create a spike-bearing terrain block (floor points +Y, ceiling points -Y) anchored at local y = 0
  private createHazardBlockGroup(isCeiling: boolean): THREE.Group {
    const group = new THREE.Group()
    const dir = isCeiling ? -1 : 1

    const blockMat = this.materials.getToon({ color: '#1f1b2e' })
    const trimMat = this.materials.getToon({ color: '#4c1d3d' })
    const spikeMat = this.materials.getToon({
      color: '#ef4444',
      emissive: '#991b1b',
      emissiveIntensity: 0.28,
    })

    // Solid terrain mass behind the spike surface
    const block = createCelMesh({
      geometry: this.hazardBlockGeo,
      material: blockMat,
      outlineMaterial: this.outlineMat,
      outlineScale: 1.01,
    })
    block.position.y = -dir * (HAZARD_BLOCK_HEIGHT * 0.5)

    // Crisp rim plate where spikes are bolted onto the block
    const trim = createCelMesh({
      geometry: this.hazardTrimGeo,
      material: trimMat,
      outlineMaterial: this.outlineMat,
      outlineScale: 1.02,
    })
    trim.position.y = -dir * 0.05

    // Two spikes affixed flush to the terrain surface (local y = 0)
    const spikeLeft = createCelMesh({
      geometry: this.spikeGeo,
      material: spikeMat,
      outlineMaterial: this.outlineMat,
    })
    spikeLeft.position.set(-0.24, dir * (SPIKE_HEIGHT * 0.5), 0)
    if (isCeiling) {
      spikeLeft.rotation.z = Math.PI
    }

    const spikeRight = createCelMesh({
      geometry: this.spikeGeo,
      material: spikeMat,
      outlineMaterial: this.outlineMat,
    })
    spikeRight.position.set(0.24, dir * (SPIKE_HEIGHT * 0.5), 0)
    if (isCeiling) {
      spikeRight.rotation.z = Math.PI
    }

    group.add(block, trim, spikeLeft, spikeRight)
    return group
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.ownedMaterials.push(mat)
    return mat
  }

  // Sync pooled 3D meshes and note labels with DashSession for this frame
  update({
    session,
    localBeat,
    labels,
  }: {
    readonly session: DashSession
    readonly localBeat: number
    readonly labels: SpriteLabelPool
  }): void {
    this.updatePlatforms(session, localBeat)
    this.updateHazards(session, localBeat)
    this.updateOutlines(session, localBeat, labels)
    this.updateSpringboards(session, localBeat)
    this.updateEncounters(session, localBeat, labels)
  }

  // Position launch and landing platforms flush beneath the Runner's feet before/after the springboard run
  private updatePlatforms(session: DashSession, localBeat: number): void {
    const outlines = session.getOutlines()
    const section = session.getSection()

    if (outlines.length === 0) {
      const startBeat = -5.5
      const endBeat = section.totalBeats + 5.5
      const width = Math.max(1, (endBeat - startBeat) * DASH_WORLD_UNITS_PER_BEAT)
      const midBeat = (startBeat + endBeat) * 0.5
      this.launchPlatform.position.set(dashBeatToWorldX(midBeat, localBeat), 1.35, 0)
      this.launchPlatform.scale.set(width, 1, 1)
      this.launchPlatform.visible = true
      this.landingPlatform.visible = false
      return
    }

    const first = outlines[0]
    const last = outlines[outlines.length - 1]

    // Launch runway extends from off-screen left up to just before the first springboard
    const launchStart = Math.min(-5.5, first.beat - 6)
    const launchEnd = first.beat - PLATFORM_GAP_BEATS
    const launchWidth = Math.max(0.5, (launchEnd - launchStart) * DASH_WORLD_UNITS_PER_BEAT)
    const launchMid = (launchStart + launchEnd) * 0.5
    this.launchPlatform.position.set(dashBeatToWorldX(launchMid, localBeat), first.y, 0)
    this.launchPlatform.scale.set(launchWidth, 1, 1)
    this.launchPlatform.visible =
      launchEnd >= localBeat - VISIBLE_BEATS_BACK &&
      launchStart <= localBeat + VISIBLE_BEATS_AHEAD

    // Landing runway starts right after the final springboard and extends past the phrase finish
    const landStart = last.beat + PLATFORM_GAP_BEATS
    const landEnd = Math.max(section.totalBeats + 5.5, last.beat + 6)
    const landWidth = Math.max(0.5, (landEnd - landStart) * DASH_WORLD_UNITS_PER_BEAT)
    const landMid = (landStart + landEnd) * 0.5
    this.landingPlatform.position.set(dashBeatToWorldX(landMid, localBeat), last.y, 0)
    this.landingPlatform.scale.set(landWidth, 1, 1)
    this.landingPlatform.visible =
      landEnd >= localBeat - VISIBLE_BEATS_BACK &&
      landStart <= localBeat + VISIBLE_BEATS_AHEAD
  }

  private updateHazards(session: DashSession, localBeat: number): void {
    let usedFloor = 0
    let usedCeil = 0
    const outlines = session.getOutlines()
    const firstBeat = outlines.length > 0 ? outlines[0].beat - PLATFORM_GAP_BEATS : Infinity
    const lastBeat =
      outlines.length > 0 ? outlines[outlines.length - 1].beat + PLATFORM_GAP_BEATS : -Infinity

    for (const seg of session.getHazards()) {
      const midBeat = (seg.startBeat + seg.endBeat) * 0.5
      if (midBeat < localBeat - VISIBLE_BEATS_BACK || midBeat > localBeat + VISIBLE_BEATS_AHEAD) {
        continue
      }
      const x = dashBeatToWorldX(midBeat, localBeat)
      const segWidth = Math.max(
        0.4,
        (seg.endBeat - seg.startBeat) * DASH_WORLD_UNITS_PER_BEAT + 0.04,
      )

      // Floor spike-bearing terrain (omitted where solid launch/landing platforms stand)
      if (midBeat >= firstBeat && midBeat <= lastBeat) {
        let fGroup = this.floorHazardGroups[usedFloor]
        if (!fGroup) {
          fGroup = this.createHazardBlockGroup(false)
          this.floorHazardGroups.push(fGroup)
          this.group.add(fGroup)
        }
        // Top of terrain block sits below seg.floorY by SPIKE_HEIGHT so spike tips reach seg.floorY
        fGroup.position.set(x, seg.floorY - SPIKE_HEIGHT, 0)
        fGroup.scale.set(segWidth, 1, 1)
        fGroup.visible = true
        usedFloor += 1
      }

      // Ceiling spike-bearing overhang (always present above the corridor)
      let cGroup = this.ceilingHazardGroups[usedCeil]
      if (!cGroup) {
        cGroup = this.createHazardBlockGroup(true)
        this.ceilingHazardGroups.push(cGroup)
        this.group.add(cGroup)
      }
      // Bottom of ceiling block sits above seg.ceilingY by SPIKE_HEIGHT so spike tips point down to seg.ceilingY
      cGroup.position.set(x, seg.ceilingY + SPIKE_HEIGHT, 0)
      cGroup.scale.set(segWidth, 1, 1)
      cGroup.visible = true
      usedCeil += 1
    }

    for (let i = usedFloor; i < this.floorHazardGroups.length; i += 1) {
      this.floorHazardGroups[i].visible = false
    }
    for (let i = usedCeil; i < this.ceilingHazardGroups.length; i += 1) {
      this.ceilingHazardGroups[i].visible = false
    }
  }

  private updateOutlines(
    session: DashSession,
    localBeat: number,
    labels: SpriteLabelPool,
  ): void {
    let used = 0
    for (const outline of session.getOutlines()) {
      if (
        outline.beat < localBeat - VISIBLE_BEATS_BACK ||
        outline.beat > localBeat + VISIBLE_BEATS_AHEAD
      ) {
        continue
      }
      if (outline.status === 'hit') {
        continue
      }

      const x = dashBeatToWorldX(outline.beat, localBeat)
      let wire = this.outlineBoxes[used]
      if (!wire) {
        const lineMat = this.trackMat(
          new THREE.LineDashedMaterial({
            color: '#38bdf8',
            dashSize: 0.14,
            gapSize: 0.08,
            transparent: true,
            opacity: 0.92,
          }),
        )
        wire = new THREE.LineSegments(this.outlineEdgesGeo, lineMat)
        wire.computeLineDistances()
        this.outlineBoxes.push(wire)
        this.group.add(wire)
      }

      const lineMat = wire.material as THREE.LineDashedMaterial
      lineMat.color.set(outline.status === 'upcoming' ? '#38bdf8' : '#f87171')
      wire.position.set(x, outline.y - 0.12, 0)
      wire.visible = true
      used += 1

      // Crisp note label ("C4", "E4", ...) right on the dashed springboard outline
      labels.place({
        spec: {
          text: outline.label,
          color: outline.status === 'upcoming' ? '#e0f2fe' : '#fecaca',
          bgColor: outline.status === 'upcoming' ? 'rgba(15, 23, 42, 0.85)' : 'rgba(127, 29, 29, 0.85)',
          borderColor: outline.status === 'upcoming' ? '#38bdf8' : '#ef4444',
          fontSizePx: 26,
          pill: true,
        },
        x,
        y: outline.y - 0.12,
        z: 0.45,
        worldHeight: 0.34,
      })
    }

    for (let i = used; i < this.outlineBoxes.length; i += 1) {
      this.outlineBoxes[i].visible = false
    }
  }

  private updateSpringboards(session: DashSession, localBeat: number): void {
    let used = 0
    for (const sb of session.getSpringboards()) {
      if (
        sb.beat < localBeat - VISIBLE_BEATS_BACK ||
        sb.beat > localBeat + VISIBLE_BEATS_AHEAD
      ) {
        continue
      }

      const x = dashBeatToWorldX(sb.beat, localBeat)
      let sbGroup = this.springGroups[used]
      if (!sbGroup) {
        sbGroup = new THREE.Group()
        const pad = createCelMesh({
          geometry: this.springPadGeo,
          material: this.materials.getToon({ color: '#34d399' }),
          outlineMaterial: this.outlineMat,
        })
        pad.name = 'pad'
        const coil = createCelMesh({
          geometry: this.springCoilGeo,
          material: this.materials.getToon({ color: '#cbd5e1' }),
          outlineMaterial: this.outlineMat,
        })
        coil.position.y = -0.18
        sbGroup.add(pad, coil)
        this.springGroups.push(sbGroup)
        this.group.add(sbGroup)
      }

      const pad = sbGroup.getObjectByName('pad') as THREE.Mesh
      const color =
        sb.status === 'matched'
          ? '#34d399'
          : sb.status === 'too-high'
            ? '#f97316'
            : '#ef4444'
      pad.material = this.materials.getToon({
        color,
        emissive: color,
        emissiveIntensity: 0.25,
      })

      const pop = Math.max(0, 1 - sb.ageSec * 4.5)
      sbGroup.position.set(x, sb.y - 0.1, 0)
      sbGroup.scale.set(1 + pop * 0.14, 1 - pop * 0.22, 1)
      sbGroup.visible = true
      used += 1
    }

    for (let i = used; i < this.springGroups.length; i += 1) {
      this.springGroups[i].visible = false
    }
  }

  private updateEncounters(
    session: DashSession,
    localBeat: number,
    labels: SpriteLabelPool,
  ): void {
    let usedWalls = 0
    let usedNasties = 0
    let usedFalling = 0

    for (const enc of session.getEncounters()) {
      if (
        enc.beat < localBeat - VISIBLE_BEATS_BACK ||
        enc.beat > localBeat + VISIBLE_BEATS_AHEAD
      ) {
        continue
      }

      const x = dashBeatToWorldX(enc.beat, localBeat)
      const cleared = enc.status === 'cleared'
      const blast = cleared ? Math.min(1, enc.clearedAgeSec * 3.5) : 0

      if (enc.kind === 'wall') {
        let wall = this.wallMeshes[usedWalls]
        if (!wall) {
          wall = createCelMesh({
            geometry: this.wallGeo,
            material: this.materials.getToon({
              color: DRUM_VOICE_BY_ID.kick.color,
              emissive: '#9a3412',
              emissiveIntensity: 0.2,
            }),
            outlineMaterial: this.outlineMat,
          })
          this.wallMeshes.push(wall)
          this.group.add(wall)
        }
        wall.position.set(x + blast * 1.4, enc.y + 0.5 + blast * 0.6, 0)
        wall.rotation.z = -blast * 1.4
        wall.scale.setScalar(Math.max(0.01, 1 - blast * 0.7))
        wall.visible = !cleared || blast < 0.95
        usedWalls += 1

        if (enc.status === 'upcoming') {
          labels.place({
            spec: {
              text: 'KICK',
              color: '#ffedd5',
              bgColor: 'rgba(154, 52, 18, 0.85)',
              borderColor: DRUM_VOICE_BY_ID.kick.color,
              fontSizePx: 22,
              pill: true,
            },
            x,
            y: enc.y + 1.25,
            z: 0.4,
            worldHeight: 0.28,
          })
        }
      } else if (enc.kind === 'nasty') {
        let item = this.nastyItems[usedNasties]
        if (!item) {
          const group = new THREE.Group()
          const domeMat = this.materials.getToon({
            color: '#c084fc',
            emissive: '#7e22ce',
            emissiveIntensity: 0.28,
          })
          const shardMat = this.materials.getToon({
            color: '#e879f9',
            emissive: '#9333ea',
            emissiveIntensity: 0.35,
          })
          const intact = createCelMesh({
            geometry: this.nastyGeo,
            material: domeMat,
            outlineMaterial: this.outlineMat,
          })
          group.add(intact)

          const shards: THREE.Mesh[] = []
          for (let i = 0; i < NASTY_SHARD_TRAJECTORIES.length; i += 1) {
            const shard = createCelMesh({
              geometry: this.nastyShardGeo,
              material: i % 2 === 0 ? domeMat : shardMat,
              outlineMaterial: this.outlineMat,
              outlineScale: 1.06,
            })
            shard.visible = false
            group.add(shard)
            shards.push(shard)
          }
          item = { group, intact, shards }
          this.nastyItems.push(item)
          this.group.add(group)
        }

        const bob = Math.sin(session.clockSec * 6 + enc.beat) * 0.08
        item.group.position.set(x, enc.y + 0.45 + bob, 0)

        if (!cleared) {
          item.group.visible = true
          item.intact.visible = true
          item.intact.rotation.y = session.clockSec * 2.4
          for (const shard of item.shards) {
            shard.visible = false
          }
        } else {
          const t = enc.clearedAgeSec
          const alive = t < 0.55
          item.group.visible = alive
          item.intact.visible = false
          if (alive) {
            const shrink = Math.max(0.01, 1 - t / 0.55)
            for (let i = 0; i < item.shards.length; i += 1) {
              const shard = item.shards[i]
              const traj = NASTY_SHARD_TRAJECTORIES[i]
              shard.visible = true
              shard.position.set(
                traj.vx * t,
                traj.vy * t - 3.8 * t * t,
                traj.vz * t,
              )
              shard.rotation.set(traj.rx * t, traj.ry * t, traj.rz * t)
              shard.scale.setScalar(shrink)
            }
          }
        }
        usedNasties += 1

        if (enc.status === 'upcoming') {
          labels.place({
            spec: {
              text: 'SNARE',
              color: '#f3e8ff',
              bgColor: 'rgba(88, 28, 135, 0.85)',
              borderColor: DRUM_VOICE_BY_ID.snare.color,
              fontSizePx: 22,
              pill: true,
            },
            x,
            y: enc.y + 1.12,
            z: 0.4,
            worldHeight: 0.28,
          })
        }
      } else {
        // Falling nuisance descends from above toward Runner's head; bounces off hard hat when blocked
        let falling = this.fallingMeshes[usedFalling]
        if (!falling) {
          falling = createCelMesh({
            geometry: this.fallingGeo,
            material: this.materials.getToon({
              color: '#94a3b8',
              emissive: '#334155',
              emissiveIntensity: 0.25,
            }),
            outlineMaterial: this.outlineMat,
          })
          this.fallingMeshes.push(falling)
          this.group.add(falling)
        }
        const beatsAway = Math.max(0, enc.beat - localBeat)
        const fallOffset = Math.min(2.2, beatsAway * 0.65)
        falling.position.set(
          x - blast * 0.8,
          enc.y + 0.98 + fallOffset + blast * 1.1,
          0,
        )
        falling.rotation.z = session.clockSec * 3.5
        falling.scale.setScalar(Math.max(0.01, 1 - blast * 0.7))
        falling.visible = !cleared || blast < 0.95
        usedFalling += 1

        if (enc.status === 'upcoming') {
          labels.place({
            spec: {
              text: 'HAT',
              color: '#fef9c3',
              bgColor: 'rgba(113, 63, 18, 0.85)',
              borderColor: '#facc15',
              fontSizePx: 22,
              pill: true,
            },
            x,
            y: enc.y + 1.45 + fallOffset * 0.65,
            z: 0.4,
            worldHeight: 0.28,
          })
        }
      }
    }

    for (let i = usedWalls; i < this.wallMeshes.length; i += 1) {
      this.wallMeshes[i].visible = false
    }
    for (let i = usedNasties; i < this.nastyItems.length; i += 1) {
      this.nastyItems[i].group.visible = false
    }
    for (let i = usedFalling; i < this.fallingMeshes.length; i += 1) {
      this.fallingMeshes[i].visible = false
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose()
    }
  }
}
