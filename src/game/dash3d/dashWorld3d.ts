import * as THREE from 'three'
import { DRUM_VOICE_BY_ID } from '../../music-core'
import type { DashSession } from '../dash'
import { CelMaterialCache, createCelMesh } from '../traversal3d/celMaterial'
import { STORYBOOK_INK } from '../traversal3d/inkCelMaterial'
import { SpriteLabelPool } from '../traversal3d/spriteLabels'
import { dashBeatToWorldX } from './dashBuilder3d'

const VISIBLE_BEATS_BACK = 3.5
const VISIBLE_BEATS_AHEAD = 8.5

// Pooled 3D Dash course: spike corridor, dashed springboard outlines, placed springboards, and drum threats
export class DashWorld3D {
  private readonly group = new THREE.Group()
  private readonly materials: CelMaterialCache
  private readonly outlineMat: THREE.MeshBasicMaterial

  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly ownedMaterials: THREE.Material[] = []

  private readonly spikeGeo: THREE.ConeGeometry
  private readonly springPadGeo: THREE.BoxGeometry
  private readonly springCoilGeo: THREE.CylinderGeometry
  private readonly outlineEdgesGeo: THREE.EdgesGeometry
  private readonly wallGeo: THREE.BoxGeometry
  private readonly nastyGeo: THREE.DodecahedronGeometry
  private readonly fallingGeo: THREE.OctahedronGeometry

  private readonly floorSpikes: THREE.Mesh[] = []
  private readonly ceilingSpikes: THREE.Mesh[] = []
  private readonly outlineBoxes: THREE.LineSegments[] = []
  private readonly springGroups: THREE.Group[] = []
  private readonly wallMeshes: THREE.Mesh[] = []
  private readonly nastyMeshes: THREE.Mesh[] = []
  private readonly fallingMeshes: THREE.Mesh[] = []

  constructor(parent: THREE.Object3D, materials: CelMaterialCache) {
    this.group.name = 'dash-world-3d'
    parent.add(this.group)
    this.materials = materials
    this.outlineMat = materials.getOutline(STORYBOOK_INK)

    // Shared cel geometries
    this.spikeGeo = this.trackGeo(new THREE.ConeGeometry(0.22, 0.5, 4))
    this.springPadGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.16, 0.65))
    this.springCoilGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.2, 0.24, 10))
    const boxForEdges = this.trackGeo(new THREE.BoxGeometry(0.98, 0.2, 0.68))
    this.outlineEdgesGeo = this.trackGeo(new THREE.EdgesGeometry(boxForEdges))
    this.wallGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 1.05, 0.72))
    this.nastyGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.34, 0))
    this.fallingGeo = this.trackGeo(new THREE.OctahedronGeometry(0.28, 0))

    // Subtle dark backdrop runway plane far below for depth
    const pitGeo = this.trackGeo(new THREE.PlaneGeometry(40, 12))
    pitGeo.rotateX(-Math.PI / 2)
    const pitMesh = new THREE.Mesh(
      pitGeo,
      materials.getToon({ color: '#0b1120' }),
    )
    pitMesh.position.set(2, -0.55, 0)
    this.group.add(pitMesh)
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
    this.updateHazards(session, localBeat)
    this.updateOutlines(session, localBeat, labels)
    this.updateSpringboards(session, localBeat)
    this.updateEncounters(session, localBeat, labels)
  }

  private updateHazards(session: DashSession, localBeat: number): void {
    let usedFloor = 0
    let usedCeil = 0
    const spikeMat = this.materials.getToon({
      color: '#ef4444',
      emissive: '#991b1b',
      emissiveIntensity: 0.28,
    })

    for (const seg of session.getHazards()) {
      const midBeat = (seg.startBeat + seg.endBeat) * 0.5
      if (midBeat < localBeat - VISIBLE_BEATS_BACK || midBeat > localBeat + VISIBLE_BEATS_AHEAD) {
        continue
      }
      const x = dashBeatToWorldX(midBeat, localBeat)

      // Floor spike
      let fSpike = this.floorSpikes[usedFloor]
      if (!fSpike) {
        fSpike = createCelMesh({
          geometry: this.spikeGeo,
          material: spikeMat,
          outlineMaterial: this.outlineMat,
        })
        this.floorSpikes.push(fSpike)
        this.group.add(fSpike)
      }
      fSpike.position.set(x, seg.floorY - 0.28, 0)
      fSpike.visible = true
      usedFloor += 1

      // Ceiling spike (inverted)
      let cSpike = this.ceilingSpikes[usedCeil]
      if (!cSpike) {
        cSpike = createCelMesh({
          geometry: this.spikeGeo,
          material: spikeMat,
          outlineMaterial: this.outlineMat,
        })
        cSpike.rotation.z = Math.PI
        this.ceilingSpikes.push(cSpike)
        this.group.add(cSpike)
      }
      cSpike.position.set(x, seg.ceilingY + 0.35, 0)
      cSpike.visible = true
      usedCeil += 1
    }

    for (let i = usedFloor; i < this.floorSpikes.length; i += 1) {
      this.floorSpikes[i].visible = false
    }
    for (let i = usedCeil; i < this.ceilingSpikes.length; i += 1) {
      this.ceilingSpikes[i].visible = false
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
        let nasty = this.nastyMeshes[usedNasties]
        if (!nasty) {
          nasty = createCelMesh({
            geometry: this.nastyGeo,
            material: this.materials.getToon({
              color: '#c084fc',
              emissive: '#7e22ce',
              emissiveIntensity: 0.28,
            }),
            outlineMaterial: this.outlineMat,
          })
          this.nastyMeshes.push(nasty)
          this.group.add(nasty)
        }
        const bob = Math.sin(session.clockSec * 6 + enc.beat) * 0.08
        nasty.position.set(x + blast * 1.1, enc.y + 0.45 + bob + blast * 0.7, 0)
        nasty.rotation.y = session.clockSec * 2.4
        nasty.scale.set(
          Math.max(0.01, 1 + blast * 0.4),
          Math.max(0.01, 1 - blast * 0.85),
          Math.max(0.01, 1 - blast * 0.4),
        )
        nasty.visible = !cleared || blast < 0.95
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
    for (let i = usedNasties; i < this.nastyMeshes.length; i += 1) {
      this.nastyMeshes[i].visible = false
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
