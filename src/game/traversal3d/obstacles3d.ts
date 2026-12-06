import * as THREE from 'three'
import { DRUM_VOICE_BY_ID, type DrumVoice } from '../../music-core'
import {
  MISSILE_FLIGHT_BEATS,
  RAINDROP_FALL_BEATS,
  computeChasmWidthBeats,
  encounterForVoice,
  formatObstacleBeatTag,
  isBossObstacleRevealed,
} from '../traversal/encounters'
import type { GameSession } from '../gameSession'
import type { CelMaterialCache } from './celMaterial'
import { createCelMesh } from './celMaterial'
import type { SpriteLabelPool } from './spriteLabels'
import { GROUND_THICKNESS, TRACK_DEPTH } from './world3d'

const MISS_COLOR = '#ef4444'
const INK_COLOR = '#1e1b2e'
const CEILING_Y = 2.6
const UMBRELLA_Y = 1.48
const FIST_REACH_X = 0.42
const SHIELD_CONTACT_X = 0.68
const SHIELD_CONTACT_Y = 0.56
const MAX_CHASM_POOL = 24
const MAX_WALL_POOL = 20
const MAX_BLOB_POOL = 20
const MAX_DEBRIS_GROUPS = 12
const MAX_RAINDROP_POOL = 36
const MAX_MISSILE_POOL = 12
const MAX_GENERIC_POOL = 20

type EncounterState = 'pending' | 'hit' | 'missed'

export interface WorldCloudOrigin {
  readonly x: number
  readonly y: number
  readonly z: number
}

interface ChasmEntry {
  readonly group: THREE.Group
  readonly pitBackdrop: THREE.Mesh
  readonly pitDepthShadow: THREE.Mesh
  readonly leftWall: THREE.Mesh
  readonly rightWall: THREE.Mesh
  readonly leftLip: THREE.Mesh
  readonly rightLip: THREE.Mesh
  readonly leftHalo: THREE.Mesh
  readonly rightHalo: THREE.Mesh
}

interface DebrisEntry {
  readonly group: THREE.Group
  readonly chunks: readonly THREE.Mesh[]
}

interface RaindropEntry {
  readonly group: THREE.Group
  readonly cloud: THREE.Group
  readonly drop: THREE.Group
  readonly dropMeshes: readonly THREE.Mesh[]
  readonly splash: THREE.Group
  readonly splashDrops: readonly THREE.Mesh[]
  readonly streaks: readonly THREE.Mesh[]
}

interface MissileEntry {
  readonly group: THREE.Group
  readonly body: THREE.Group
  readonly bodyMeshes: readonly THREE.Mesh[]
  readonly exhaust: readonly THREE.Mesh[]
  readonly burst: THREE.Group
  readonly burstRing: THREE.Mesh
  readonly burstSparks: readonly THREE.Mesh[]
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

// Compute 3D missile position and flight tangent angle matching 2D homing curve
function missileWorldPose(beatsUntil: number): {
  readonly x: number
  readonly y: number
  readonly angle: number
  readonly visible: boolean
} {
  if (beatsUntil < 0) {
    return {
      x: SHIELD_CONTACT_X + beatsUntil,
      y: SHIELD_CONTACT_Y,
      angle: Math.PI,
      visible: true,
    }
  }
  const t = clamp01(1 - beatsUntil / MISSILE_FLIGHT_BEATS)
  const u = 1 - t
  const startX = MISSILE_FLIGHT_BEATS + 1.5
  const startY = CEILING_Y - 0.1
  const ctrlX = 1.2
  const ctrlY = CEILING_Y + 0.35
  const x = u * u * startX + 2 * u * t * ctrlX + t * t * SHIELD_CONTACT_X
  const y = u * u * startY + 2 * u * t * ctrlY + t * t * SHIELD_CONTACT_Y
  const dx = 2 * u * (ctrlX - startX) + 2 * t * (SHIELD_CONTACT_X - ctrlX)
  const dy = 2 * u * (ctrlY - startY) + 2 * t * (SHIELD_CONTACT_Y - ctrlY)
  return {
    x,
    y,
    angle: Math.atan2(dy, dx),
    visible: beatsUntil <= MISSILE_FLIGHT_BEATS,
  }
}

// Pooled cel-shaded 3D Traversal encounters, debris, splashes, and beat tags
export class TraversalObstacles3D {
  readonly group = new THREE.Group()
  private readonly materials: CelMaterialCache
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly chasms: ChasmEntry[] = []
  private readonly walls: THREE.Group[] = []
  private readonly blobs: THREE.Group[] = []
  private readonly debris: DebrisEntry[] = []
  private readonly raindrops: RaindropEntry[] = []
  private readonly missiles: MissileEntry[] = []
  private readonly generics: THREE.Mesh[] = []

  constructor(scene: THREE.Scene, materials: CelMaterialCache) {
    this.materials = materials
    scene.add(this.group)
    this.buildChasmPool()
    this.buildWallAndBlobPools()
    this.buildDebrisPool()
    this.buildRaindropPool()
    this.buildMissilePool()
    this.buildGenericPool()
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  private buildChasmPool(): void {
    const pitDepth = GROUND_THICKNESS + 0.1
    const backdropGeo = this.trackGeo(new THREE.PlaneGeometry(1, pitDepth))
    const depthShadowGeo = this.trackGeo(new THREE.PlaneGeometry(1, pitDepth * 0.72))
    const wallGeo = this.trackGeo(new THREE.BoxGeometry(0.08, pitDepth, TRACK_DEPTH * 1.005))
    const lipGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.11, TRACK_DEPTH * 1.02))
    const haloGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.16, TRACK_DEPTH * 1.04))

    const backdropMat = this.materials.getBasic({ color: '#03040a' })
    const shadowMat = this.materials.getBasic({
      color: '#000000',
      transparent: true,
      opacity: 0.75,
    })
    const wallMat = this.materials.getToon({ color: '#1e2b4d' })

    for (let i = 0; i < MAX_CHASM_POOL; i += 1) {
      const group = new THREE.Group()
      group.visible = false

      // Deep dark void back-wall inside the cutout so the chasm drops visibly below the ground
      const pitBackdrop = new THREE.Mesh(backdropGeo, backdropMat)
      pitBackdrop.position.set(0.5, -pitDepth * 0.5 - 0.02, -TRACK_DEPTH * 0.48)
      group.add(pitBackdrop)

      // Darker abyss layer deeper in the pit for vertical depth cue
      const pitDepthShadow = new THREE.Mesh(depthShadowGeo, shadowMat)
      pitDepthShadow.position.set(0.5, -pitDepth * 0.64, -TRACK_DEPTH * 0.44)
      group.add(pitDepthShadow)

      // Crisp left & right vertical cliff walls descending into the pit
      const leftWall = new THREE.Mesh(wallGeo, wallMat)
      leftWall.position.set(-0.04, -pitDepth * 0.5 - 0.02, 0)
      const rightWall = new THREE.Mesh(wallGeo, wallMat)
      rightWall.position.set(1.04, -pitDepth * 0.5 - 0.02, 0)
      group.add(leftWall, rightWall)

      // Glowing kick-colored takeoff & landing rim lips at the top cliff edges
      const kickMat = this.materials.getToon({
        color: DRUM_VOICE_BY_ID.kick.color,
        emissive: DRUM_VOICE_BY_ID.kick.color,
        emissiveIntensity: 0.55,
      })
      const haloMat = this.materials.getBasic({
        color: DRUM_VOICE_BY_ID.kick.color,
        transparent: true,
        opacity: 0.3,
      })
      const leftLip = new THREE.Mesh(lipGeo, kickMat)
      const rightLip = new THREE.Mesh(lipGeo, kickMat)
      const leftHalo = new THREE.Mesh(haloGeo, haloMat)
      const rightHalo = new THREE.Mesh(haloGeo, haloMat)
      leftLip.position.set(-0.03, -0.02, 0)
      rightLip.position.set(1.03, -0.02, 0)
      leftHalo.position.set(-0.03, -0.02, 0)
      rightHalo.position.set(1.03, -0.02, 0)
      group.add(leftHalo, rightHalo, leftLip, rightLip)

      this.group.add(group)
      this.chasms.push({
        group,
        pitBackdrop,
        pitDepthShadow,
        leftWall,
        rightWall,
        leftLip,
        rightLip,
        leftHalo,
        rightHalo,
      })
    }
  }

  private buildWallAndBlobPools(): void {
    const wallGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.96, 1.48))
    const mortarGeo = this.trackGeo(new THREE.BoxGeometry(0.3, 0.035, 1.5))
    const crackGeo = this.trackGeo(new THREE.BoxGeometry(0.3, 0.34, 0.04))
    const blobGeo = this.trackGeo(new THREE.SphereGeometry(0.3, 14, 10))
    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.055, 8, 6))
    const browGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.03, 0.14))
    const snareMat = this.materials.getToon({ color: DRUM_VOICE_BY_ID.snare.color })
    const outlineMat = this.materials.getOutline(INK_COLOR)
    const inkMat = this.materials.getBasic({ color: INK_COLOR })

    for (let i = 0; i < MAX_WALL_POOL; i += 1) {
      const group = new THREE.Group()
      group.visible = false
      const brick = createCelMesh({
        geometry: wallGeo,
        material: snareMat,
        outlineMaterial: outlineMat,
        outlineScale: 1.07,
      })
      brick.position.set(0.14, 0.48, 0)
      group.add(brick)

      const mortar = new THREE.Mesh(mortarGeo, inkMat)
      mortar.position.set(0.14, 0.48, 0)
      group.add(mortar)

      const crack = new THREE.Mesh(crackGeo, inkMat)
      crack.position.set(0.14, 0.52, 0.22)
      crack.rotation.x = 0.38
      group.add(crack)

      this.group.add(group)
      this.walls.push(group)
    }

    for (let i = 0; i < MAX_BLOB_POOL; i += 1) {
      const group = new THREE.Group()
      group.visible = false
      const body = createCelMesh({
        geometry: blobGeo,
        material: snareMat,
        outlineMaterial: outlineMat,
        outlineScale: 1.09,
      })
      body.scale.set(0.95, 1.12, 0.95)
      body.position.set(0.18, 0.33, 0)
      group.add(body)

      for (const zOff of [-0.11, 0.11]) {
        const eye = new THREE.Mesh(eyeGeo, inkMat)
        eye.position.set(-0.08, 0.41, zOff)
        group.add(eye)
        const brow = new THREE.Mesh(browGeo, inkMat)
        brow.position.set(-0.09, 0.5, zOff)
        brow.rotation.x = zOff < 0 ? 0.35 : -0.35
        group.add(brow)
      }

      this.group.add(group)
      this.blobs.push(group)
    }
  }

  private buildDebrisPool(): void {
    const chunkGeo = this.trackGeo(new THREE.BoxGeometry(0.13, 0.11, 0.12))
    const snareMat = this.materials.getToon({ color: DRUM_VOICE_BY_ID.snare.color })

    for (let i = 0; i < MAX_DEBRIS_GROUPS; i += 1) {
      const group = new THREE.Group()
      group.visible = false
      const chunks: THREE.Mesh[] = []
      for (let c = 0; c < 6; c += 1) {
        const chunk = new THREE.Mesh(chunkGeo, snareMat)
        group.add(chunk)
        chunks.push(chunk)
      }
      this.group.add(group)
      this.debris.push({ group, chunks })
    }
  }

  private buildRaindropPool(): void {
    const puffGeo = this.trackGeo(new THREE.SphereGeometry(0.16, 10, 8))
    const coneGeo = this.trackGeo(new THREE.ConeGeometry(0.085, 0.2, 8))
    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 8, 6))
    const splashGeo = this.trackGeo(new THREE.SphereGeometry(0.045, 6, 5))
    const streakGeo = this.trackGeo(new THREE.BoxGeometry(1, 0.032, 0.032))
    const hihatColor = DRUM_VOICE_BY_ID['hihat-closed'].color
    const cloudMat = this.materials.getToon({ color: hihatColor, transparent: true, opacity: 0.72 })
    const dropMat = this.materials.getToon({ color: hihatColor })
    const streakMat = this.materials.getBasic({ color: hihatColor, transparent: true, opacity: 0.55 })

    for (let i = 0; i < MAX_RAINDROP_POOL; i += 1) {
      const group = new THREE.Group()
      group.visible = false

      const cloud = new THREE.Group()
      for (const [dx, r] of [[-0.14, 0.78], [0, 1.05], [0.15, 0.78]] as const) {
        const puff = new THREE.Mesh(puffGeo, cloudMat)
        puff.position.set(dx, 0, 0)
        puff.scale.setScalar(r)
        cloud.add(puff)
      }
      group.add(cloud)

      const drop = new THREE.Group()
      const cone = new THREE.Mesh(coneGeo, dropMat)
      cone.position.y = 0.08
      const bulb = new THREE.Mesh(bulbGeo, dropMat)
      bulb.position.y = -0.02
      drop.add(cone, bulb)
      group.add(drop)

      const splash = new THREE.Group()
      const splashDrops: THREE.Mesh[] = []
      for (let s = 0; s < 4; s += 1) {
        const sd = new THREE.Mesh(splashGeo, dropMat)
        splash.add(sd)
        splashDrops.push(sd)
      }
      group.add(splash)

      const streaks: THREE.Mesh[] = []
      for (let st = 0; st < 3; st += 1) {
        const streak = new THREE.Mesh(streakGeo, streakMat)
        streak.visible = false
        group.add(streak)
        streaks.push(streak)
      }

      this.group.add(group)
      this.raindrops.push({
        group,
        cloud,
        drop,
        dropMeshes: [cone, bulb],
        splash,
        splashDrops,
        streaks,
      })
    }
  }

  private buildMissilePool(): void {
    const fuseGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.32, 10))
    fuseGeo.rotateZ(-Math.PI / 2)
    const noseGeo = this.trackGeo(new THREE.ConeGeometry(0.088, 0.18, 10))
    noseGeo.rotateZ(-Math.PI / 2)
    const finGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.24, 0.03))
    const exhaustGeo = this.trackGeo(new THREE.SphereGeometry(0.075, 8, 6))
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.45, 0.045, 8, 24))
    const sparkGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.035, 0.035))
    const crashColor = DRUM_VOICE_BY_ID.crash.color
    const crashMat = this.materials.getToon({ color: crashColor })
    const outlineMat = this.materials.getOutline(INK_COLOR)
    const finMat = this.materials.getToon({ color: INK_COLOR })
    const hotMat = this.materials.getBasic({ color: '#fff7cc', transparent: true, opacity: 0.65 })
    const trailMat = this.materials.getBasic({ color: crashColor, transparent: true, opacity: 0.48 })
    const burstMat = this.materials.getBasic({ color: crashColor, transparent: true, opacity: 0.85 })

    for (let i = 0; i < MAX_MISSILE_POOL; i += 1) {
      const group = new THREE.Group()
      group.visible = false

      const body = new THREE.Group()
      const fuse = createCelMesh({
        geometry: fuseGeo,
        material: crashMat,
        outlineMaterial: outlineMat,
        outlineScale: 1.12,
      })
      const nose = createCelMesh({
        geometry: noseGeo,
        material: crashMat,
        outlineMaterial: outlineMat,
        outlineScale: 1.12,
      })
      nose.position.x = 0.24
      const finV = new THREE.Mesh(finGeo, finMat)
      finV.position.x = -0.15
      const finH = new THREE.Mesh(finGeo, finMat)
      finH.position.x = -0.15
      finH.rotation.x = Math.PI / 2
      body.add(fuse, nose, finV, finH)
      group.add(body)

      const exhaust: THREE.Mesh[] = []
      for (let e = 0; e < 5; e += 1) {
        const puff = new THREE.Mesh(exhaustGeo, e < 2 ? hotMat : trailMat)
        group.add(puff)
        exhaust.push(puff)
      }

      const burst = new THREE.Group()
      const burstRing = new THREE.Mesh(ringGeo, burstMat)
      burst.add(burstRing)
      const burstSparks: THREE.Mesh[] = []
      for (let s = 0; s < 6; s += 1) {
        const spark = new THREE.Mesh(sparkGeo, burstMat)
        burst.add(spark)
        burstSparks.push(spark)
      }
      group.add(burst)

      this.group.add(group)
      this.missiles.push({
        group,
        body,
        bodyMeshes: [fuse, nose],
        exhaust,
        burst,
        burstRing,
        burstSparks,
      })
    }
  }

  private buildGenericPool(): void {
    const orbGeo = this.trackGeo(new THREE.SphereGeometry(0.18, 12, 10))
    const defaultMat = this.materials.getToon({ color: '#a78bfa' })
    for (let i = 0; i < MAX_GENERIC_POOL; i += 1) {
      const mesh = new THREE.Mesh(orbGeo, defaultMat)
      mesh.visible = false
      this.group.add(mesh)
      this.generics.push(mesh)
    }
  }

  // Update all pooled 3D obstacles for the current song beat
  update({
    session,
    rawBeat,
    minVisibleBeat,
    maxVisibleBeat,
    cloudOrigin,
    labels,
  }: {
    session: GameSession
    rawBeat: number
    minVisibleBeat: number
    maxVisibleBeat: number
    cloudOrigin: WorldCloudOrigin | null
    labels: SpriteLabelPool
  }): void {
    const activeRun = session.getActiveRun()
    const prevRun = session.getPreviousRun()
    const projectedNext = session.getProjectedNextSection()

    const chasmWidthBeats = computeChasmWidthBeats({
      timingPreset: session.getTimingPreset(),
      bpm: session.transport.getBpm(),
    })

    let chasmIdx = 0
    let wallIdx = 0
    let blobIdx = 0
    let debrisIdx = 0
    let raindropIdx = 0
    let missileIdx = 0
    let genericIdx = 0

    // Assemble visible section slices matching 2D traversal visibility rules
    const slices = [
      ...(prevRun && prevRun.endBeat >= minVisibleBeat
        ? [{ runId: prevRun.runId, section: prevRun.section, startBeat: prevRun.startBeat, preview: false }]
        : []),
      { runId: activeRun.runId, section: activeRun.section, startBeat: activeRun.startBeat, preview: false },
      ...(activeRun.endBeat <= maxVisibleBeat
        ? [{ runId: null, section: projectedNext, startBeat: activeRun.endBeat, preview: true }]
        : []),
    ]

    for (const slice of slices) {
      const sliceLaunchBeat =
        slice.section.boss && slice.section.kind === 'call-response'
          ? Math.max(4, slice.section.phraseMeasures * 4)
          : 4

      for (const note of slice.section.expectedDrums) {
        if (note.role === 'boss') {
          continue
        }
        // Hide boss obstacles during the victory cruise after boss defeat
        if (session.bossDefeatedAgeSec !== null && slice.section.boss && slice.startBeat >= activeRun.startBeat) {
          continue
        }
        // Reveal boss obstacles only once the boss plays their call beat
        if (
          slice.section.boss &&
          (slice.preview ||
            !isBossObstacleRevealed({
              section: slice.section,
              startBeat: slice.startBeat,
              noteBeat: note.beat,
              rawBeat,
            }))
        ) {
          continue
        }

        const absBeat = slice.startBeat + note.beat
        const beatsUntil = absBeat - rawBeat
        if (beatsUntil < minVisibleBeat - rawBeat - 1 || beatsUntil > maxVisibleBeat - rawBeat + 1) {
          continue
        }
        if (
          cloudOrigin &&
          (note.voice === 'hihat-closed' || note.voice === 'hihat-open') &&
          beatsUntil > sliceLaunchBeat + 0.08
        ) {
          continue
        }

        const key = slice.runId !== null ? `${slice.runId}:${note.id}` : ''
        const state: EncounterState =
          key !== '' && session.hitNoteKeys.has(key)
            ? 'hit'
            : key !== '' && session.missedNoteKeys.has(key)
              ? 'missed'
              : 'pending'

        const kind = encounterForVoice(note.voice)
        if (kind === 'chasm' && chasmIdx < this.chasms.length) {
          this.placeChasm({
            entry: this.chasms[chasmIdx],
            beatsUntil,
            chasmWidthBeats,
            state,
          })
          chasmIdx += 1
        } else if (kind === 'wall') {
          const placed = this.placeWallOrBlob({
            beatsUntil,
            state,
            variant: Math.floor(absBeat),
            wallIdx,
            blobIdx,
            debrisIdx,
          })
          wallIdx = placed.wallIdx
          blobIdx = placed.blobIdx
          debrisIdx = placed.debrisIdx
        } else if (kind === 'raindrop' && raindropIdx < this.raindrops.length) {
          this.placeRaindrop({
            entry: this.raindrops[raindropIdx],
            beatsUntil,
            state,
            cloudOrigin,
            launchBeat: sliceLaunchBeat,
          })
          raindropIdx += 1
        } else if (kind === 'missile' && missileIdx < this.missiles.length) {
          this.placeMissile({
            entry: this.missiles[missileIdx],
            beatsUntil,
            state,
          })
          missileIdx += 1
        } else if (kind === null && genericIdx < this.generics.length) {
          this.placeGeneric({
            mesh: this.generics[genericIdx],
            beatsUntil,
            voice: note.voice,
            state,
          })
          genericIdx += 1
        }

        // Attach a compact beat-position tag to upcoming pending obstacles
        if (state === 'pending' && beatsUntil >= -0.05 && beatsUntil <= maxVisibleBeat - rawBeat) {
          const beatInBar = ((note.beat % 4) + 4) % 4
          const y = kind === 'raindrop' ? CEILING_Y + 0.34 : 0.18
          const z = kind === 'raindrop' ? 0.15 : TRACK_DEPTH * 0.5 + 0.16
          labels.place({
            spec: {
              text: formatObstacleBeatTag(beatInBar),
              color: DRUM_VOICE_BY_ID[note.voice].color,
              fontSizePx: 22,
              bgColor: 'rgba(15, 23, 42, 0.86)',
              pill: true,
            },
            x: beatsUntil,
            y,
            z,
            worldHeight: 0.24,
            opacity: slice.preview ? 0.55 : 0.95,
          })
        }
      }
    }

    this.hideUnused({
      chasmIdx,
      wallIdx,
      blobIdx,
      debrisIdx,
      raindropIdx,
      missileIdx,
      genericIdx,
    })
  }

  private placeChasm({
    entry,
    beatsUntil,
    chasmWidthBeats,
    state,
  }: {
    entry: ChasmEntry
    beatsUntil: number
    chasmWidthBeats: number
    state: EncounterState
  }): void {
    entry.group.visible = true
    entry.group.position.set(beatsUntil, 0, 0)
    entry.pitBackdrop.scale.x = chasmWidthBeats
    entry.pitBackdrop.position.x = chasmWidthBeats * 0.5
    entry.pitDepthShadow.scale.x = chasmWidthBeats
    entry.pitDepthShadow.position.x = chasmWidthBeats * 0.5
    entry.rightWall.position.x = chasmWidthBeats + 0.04
    entry.rightLip.position.x = chasmWidthBeats + 0.03
    entry.rightHalo.position.x = chasmWidthBeats + 0.03

    const edgeColor = state === 'missed' ? MISS_COLOR : DRUM_VOICE_BY_ID.kick.color
    const lipMat = this.materials.getToon({
      color: edgeColor,
      emissive: edgeColor,
      emissiveIntensity: state === 'hit' ? 0.8 : 0.45,
    })
    const haloMat = this.materials.getBasic({
      color: edgeColor,
      transparent: true,
      opacity: state === 'hit' ? 0.36 : 0.2,
    })
    entry.leftLip.material = lipMat
    entry.rightLip.material = lipMat
    entry.leftHalo.material = haloMat
    entry.rightHalo.material = haloMat
  }

  private placeWallOrBlob({
    beatsUntil,
    state,
    variant,
    wallIdx,
    blobIdx,
    debrisIdx,
  }: {
    beatsUntil: number
    state: EncounterState
    variant: number
    wallIdx: number
    blobIdx: number
    debrisIdx: number
  }): { wallIdx: number; blobIdx: number; debrisIdx: number } {
    const x = beatsUntil + FIST_REACH_X

    // Shatter into flying debris cubes after contact
    if (state !== 'pending' && beatsUntil < 0) {
      const since = -beatsUntil
      if (since <= 1 && debrisIdx < this.debris.length) {
        const d = this.debris[debrisIdx]
        const debrisColor = state === 'hit' ? DRUM_VOICE_BY_ID.snare.color : MISS_COLOR
        const mat = this.materials.getToon({
          color: debrisColor,
          transparent: true,
          opacity: Math.max(0.05, 1 - since),
        })
        d.group.visible = true
        d.group.position.set(x + 0.14, 0.45, 0)
        d.chunks.forEach((chunk, idx) => {
          const angle = -Math.PI * 0.75 + (idx / 5) * Math.PI * 0.9
          const dist = since * 1.45
          chunk.material = mat
          chunk.position.set(
            Math.cos(angle) * dist + since * 0.6,
            Math.sin(angle) * dist + since * 0.85 - since * since * 1.65,
            ((idx % 3) - 1) * 0.25 * since,
          )
          chunk.rotation.set(since * 6 + idx, since * 5, idx)
        })
        debrisIdx += 1
      }
      return { wallIdx, blobIdx, debrisIdx }
    }

    if (variant % 2 === 0 && wallIdx < this.walls.length) {
      const wall = this.walls[wallIdx]
      wall.visible = true
      wall.position.set(x, 0, 0)
      wallIdx += 1
    } else if (blobIdx < this.blobs.length) {
      const blob = this.blobs[blobIdx]
      blob.visible = true
      const bounce = Math.abs(Math.sin(beatsUntil * Math.PI * 2)) * 0.14
      blob.position.set(x, bounce, 0)
      blobIdx += 1
    }
    return { wallIdx, blobIdx, debrisIdx }
  }

  private placeRaindrop({
    entry,
    beatsUntil,
    state,
    cloudOrigin,
    launchBeat,
  }: {
    entry: RaindropEntry
    beatsUntil: number
    state: EncounterState
    cloudOrigin: WorldCloudOrigin | null
    launchBeat: number
  }): void {
    entry.group.visible = true
    const launchWindow = 0.75
    const isLaunching =
      Boolean(cloudOrigin) && beatsUntil > launchBeat - launchWindow && beatsUntil <= launchBeat + 0.08
    const launchT = isLaunching ? clamp01((launchBeat + 0.05 - beatsUntil) / launchWindow) : 1
    const launchEase = 1 - Math.pow(1 - launchT, 3)

    const cloudX =
      isLaunching && cloudOrigin ? cloudOrigin.x + (beatsUntil - cloudOrigin.x) * launchEase : beatsUntil
    const cloudY =
      isLaunching && cloudOrigin
        ? cloudOrigin.y + (CEILING_Y - cloudOrigin.y) * launchEase + Math.sin(launchT * Math.PI) * 0.32
        : CEILING_Y
    const cloudZ = isLaunching && cloudOrigin ? cloudOrigin.z * (1 - launchEase) : 0
    const cloudFade = clamp01(beatsUntil + 0.4)

    entry.cloud.visible = cloudFade > 0.01
    entry.cloud.position.set(cloudX, cloudY, cloudZ)
    entry.cloud.scale.setScalar((isLaunching ? 0.45 + 0.55 * launchEase : 1) * Math.max(0.2, cloudFade))

    // Wind streaks trailing from the boss hi-hat toward the rising cloud
    if (isLaunching && cloudOrigin) {
      const dx = cloudOrigin.x - cloudX
      const dy = cloudOrigin.y - cloudY
      const angle = Math.atan2(dy, dx)
      const trailLen = Math.min(Math.hypot(dx, dy), 0.35 + (1 - launchT) * 0.65)
      entry.streaks.forEach((streak, idx) => {
        streak.visible = true
        streak.scale.x = Math.max(0.08, trailLen)
        streak.position.set(
          cloudX + Math.cos(angle) * (0.18 + trailLen * 0.5),
          cloudY + Math.sin(angle) * (0.18 + trailLen * 0.5) + (idx - 1) * 0.08,
          cloudZ,
        )
        streak.rotation.z = angle
      })
    } else {
      for (const streak of entry.streaks) {
        streak.visible = false
      }
    }

    // Umbrella splash droplets on hit after contact
    if (state === 'hit' && beatsUntil < 0) {
      entry.drop.visible = false
      const since = -beatsUntil
      entry.splash.visible = since < 0.6
      if (since < 0.6) {
        entry.splash.position.set(0, UMBRELLA_Y, 0)
        entry.splashDrops.forEach((sd, idx) => {
          const side = idx < 2 ? -1 : 1
          const tier = idx % 2
          sd.position.set(
            side * (0.24 + since * 0.9 + tier * 0.12),
            0.12 + since * 0.45 - since * since * 1.4 + tier * 0.06,
            (tier === 0 ? 1 : -1) * 0.08,
          )
        })
      }
      return
    }

    entry.splash.visible = false
    if (isLaunching && launchT < 0.75) {
      entry.drop.visible = false
      return
    }

    const fall = clamp01(1 - beatsUntil / RAINDROP_FALL_BEATS)
    const dropY =
      beatsUntil >= 0
        ? CEILING_Y - (CEILING_Y - UMBRELLA_Y) * fall * fall
        : UMBRELLA_Y + beatsUntil * 1.4
    if (state === 'missed' && dropY < 0) {
      entry.drop.visible = false
      return
    }

    entry.drop.visible = true
    entry.drop.position.set(beatsUntil, dropY, 0)
    const dropMat = this.materials.getToon({
      color: state === 'missed' ? MISS_COLOR : DRUM_VOICE_BY_ID['hihat-closed'].color,
    })
    for (const mesh of entry.dropMeshes) {
      mesh.material = dropMat
    }
  }

  private placeMissile({
    entry,
    beatsUntil,
    state,
  }: {
    entry: MissileEntry
    beatsUntil: number
    state: EncounterState
  }): void {
    const pose = missileWorldPose(beatsUntil)
    if (state === 'hit' && beatsUntil < 0) {
      const since = -beatsUntil
      if (since > 0.7) {
        entry.group.visible = false
        return
      }
      entry.group.visible = true
      entry.body.visible = false
      for (const puff of entry.exhaust) {
        puff.visible = false
      }
      const t = since / 0.7
      entry.burst.visible = true
      entry.burst.position.set(SHIELD_CONTACT_X, SHIELD_CONTACT_Y, 0)
      entry.burstRing.scale.setScalar(0.35 + t * 1.35)
      entry.burstSparks.forEach((spark, idx) => {
        const a = (idx / 6) * Math.PI * 2
        const r = 0.25 + t * 0.75
        spark.position.set(Math.cos(a) * r, Math.sin(a) * r, 0)
        spark.rotation.z = a
      })
      return
    }

    if (!pose.visible || (state === 'missed' && beatsUntil < -0.35)) {
      entry.group.visible = false
      return
    }

    entry.group.visible = true
    entry.burst.visible = false
    entry.body.visible = true
    entry.body.position.set(pose.x, pose.y, 0)
    entry.body.rotation.z = pose.angle

    const mat = this.materials.getToon({
      color: state === 'missed' ? MISS_COLOR : DRUM_VOICE_BY_ID.crash.color,
    })
    for (const mesh of entry.bodyMeshes) {
      mesh.material = mat
    }

    entry.exhaust.forEach((puff, idx) => {
      const back = missileWorldPose(beatsUntil + (idx + 1) * 0.05)
      puff.visible = back.visible
      puff.position.set(back.x, back.y, 0)
      puff.scale.setScalar(Math.max(0.25, 1 - idx * 0.16))
    })
  }

  private placeGeneric({
    mesh,
    beatsUntil,
    voice,
    state,
  }: {
    mesh: THREE.Mesh
    beatsUntil: number
    voice: DrumVoice
    state: EncounterState
  }): void {
    mesh.visible = true
    mesh.position.set(beatsUntil, 0.72 + Math.sin(beatsUntil * Math.PI * 2) * 0.06, 0)
    const color = state === 'missed' ? MISS_COLOR : DRUM_VOICE_BY_ID[voice].color
    mesh.material = this.materials.getToon({
      color,
      emissive: color,
      emissiveIntensity: state === 'hit' ? 0.6 : 0.2,
    })
  }

  private hideUnused({
    chasmIdx,
    wallIdx,
    blobIdx,
    debrisIdx,
    raindropIdx,
    missileIdx,
    genericIdx,
  }: {
    chasmIdx: number
    wallIdx: number
    blobIdx: number
    debrisIdx: number
    raindropIdx: number
    missileIdx: number
    genericIdx: number
  }): void {
    for (let i = chasmIdx; i < this.chasms.length; i += 1) {
      this.chasms[i].group.visible = false
    }
    for (let i = wallIdx; i < this.walls.length; i += 1) {
      this.walls[i].visible = false
    }
    for (let i = blobIdx; i < this.blobs.length; i += 1) {
      this.blobs[i].visible = false
    }
    for (let i = debrisIdx; i < this.debris.length; i += 1) {
      this.debris[i].group.visible = false
    }
    for (let i = raindropIdx; i < this.raindrops.length; i += 1) {
      this.raindrops[i].group.visible = false
    }
    for (let i = missileIdx; i < this.missiles.length; i += 1) {
      this.missiles[i].group.visible = false
    }
    for (let i = genericIdx; i < this.generics.length; i += 1) {
      this.generics[i].visible = false
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    this.geometries.length = 0
  }
}
