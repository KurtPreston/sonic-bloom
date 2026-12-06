import * as THREE from 'three'
import type { BossIdentity, DrumVoice } from '../../music-core'
import type { ActionPulse, GameSession } from '../gameSession'
import type { CelMaterialCache } from './celMaterial'
import { createCelMesh } from './celMaterial'
import type { WorldCloudOrigin } from './obstacles3d'
import type { SpriteLabelPool } from './spriteLabels'

interface BossVisualTheme {
  readonly kickBadgeText: string
  readonly defeatSpeech: string
}

// Per-boss visual labels shared between the 3D drum kit and defeat callout
function getBossVisualTheme(bossId: BossIdentity['id']): BossVisualTheme {
  if (bossId === 'boots') {
    return {
      kickBadgeText: 'CATS',
      defeatSpeech: 'MEOW! MY BOOTS!!',
    }
  }
  return {
    kickBadgeText: '4/4',
    defeatSpeech: 'NOOO! MY 4/4!!',
  }
}

const INK_COLOR = '#161326'
const HIHAT_LOCAL_X = -0.74
const HIHAT_LOCAL_Y = 1.24
const HIHAT_LOCAL_Z = 0.25

function recentBossHitIntensity(pulses: readonly ActionPulse[], voice: DrumVoice): number {
  let maxIntensity = 0
  for (const pulse of pulses) {
    if (pulse.grade !== 'boss-call' || pulse.voice !== voice) {
      continue
    }
    const remaining = Math.max(0, 1 - pulse.ageSec / pulse.durationSec)
    if (remaining > maxIntensity) {
      maxIntensity = remaining
    }
  }
  return maxIntensity
}

// Cel-shaded 3D rolling boss rig with drum kit, Claus/Boots characters, summon rings, and defeat boom
export class BossRig3D {
  readonly group = new THREE.Group()
  private readonly materials: CelMaterialCache
  private readonly geometries: THREE.BufferGeometry[] = []

  // Main live rig parts
  private readonly rigBody = new THREE.Group()
  private readonly wheels: THREE.Group[] = []
  private trimStrip!: THREE.Mesh
  private readonly kickDrumGroup = new THREE.Group()
  private snareTop!: THREE.Mesh
  private hihatCymbal!: THREE.Mesh

  // Boss character sub-groups (toggled by boss.id)
  private readonly clausGroup = new THREE.Group()
  private readonly clausLeftStick = new THREE.Group()
  private readonly clausRightStick = new THREE.Group()
  private readonly bootsGroup = new THREE.Group()
  private readonly bootsTail = new THREE.Group()
  private readonly bootsFoot = new THREE.Group()
  private readonly bootsLeftStick = new THREE.Group()
  private readonly bootsRightStick = new THREE.Group()

  // Summon shockwave rings
  private kickRing!: THREE.Mesh
  private snareWave!: THREE.Mesh
  private hatRing!: THREE.Mesh

  // Defeat explosion elements
  private readonly defeatGroup = new THREE.Group()
  private starburst!: THREE.Mesh
  private readonly smokePuffs: THREE.Mesh[] = []
  private readonly debrisParts: THREE.Mesh[] = []

  constructor(scene: THREE.Scene, materials: CelMaterialCache) {
    this.materials = materials
    this.group.visible = false
    scene.add(this.group)

    this.group.add(this.rigBody)
    this.buildWheeledPlatform()
    this.buildDrumKit()
    this.buildClausMouse()
    this.buildBootsCat()
    this.buildSummonEffects()
    this.buildDefeatEffects()
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo)
    return geo
  }

  private buildWheeledPlatform(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(2.2, 0.28, 1.38))
    const deck = createCelMesh({
      geometry: deckGeo,
      material: this.materials.getToon({ color: '#1e293b' }),
      outlineMaterial: outline,
      outlineScale: 1.05,
    })
    deck.position.set(0, 0.36, 0)
    this.rigBody.add(deck)

    // Neon trim strip along the front edge of the chassis
    const trimGeo = this.trackGeo(new THREE.BoxGeometry(1.98, 0.06, 1.42))
    this.trimStrip = new THREE.Mesh(
      trimGeo,
      this.materials.getBasic({ color: '#38bdf8' }),
    )
    this.trimStrip.position.set(0, 0.36, 0)
    this.rigBody.add(this.trimStrip)

    // Four spoked rolling wheels (two on each side of the track)
    const tireGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14))
    tireGeo.rotateX(Math.PI / 2)
    const hubGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 10))
    hubGeo.rotateX(Math.PI / 2)
    const spokeGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.04, 0.15))

    const tireMat = this.materials.getToon({ color: '#0f172a' })
    const hubMat = this.materials.getToon({ color: '#fde047' })
    const spokeMat = this.materials.getToon({ color: '#c084fc' })

    for (const wx of [-0.72, 0.72]) {
      for (const wz of [-0.66, 0.66]) {
        const wheel = new THREE.Group()
        wheel.position.set(wx, 0.24, wz)
        const tire = createCelMesh({
          geometry: tireGeo,
          material: tireMat,
          outlineMaterial: outline,
          outlineScale: 1.1,
        })
        const hub = new THREE.Mesh(hubGeo, hubMat)
        const spokeA = new THREE.Mesh(spokeGeo, spokeMat)
        const spokeB = new THREE.Mesh(spokeGeo, spokeMat)
        spokeB.rotation.z = Math.PI / 2
        wheel.add(tire, hub, spokeA, spokeB)
        this.rigBody.add(wheel)
        this.wheels.push(wheel)
      }
    }
  }

  private buildDrumKit(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const standMat = this.materials.getToon({ color: '#94a3b8' })

    // Front kick drum facing left/viewer
    const kickShellGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 16))
    kickShellGeo.rotateZ(Math.PI / 2)
    const kickHeadGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.46, 16))
    kickHeadGeo.rotateZ(Math.PI / 2)

    this.kickDrumGroup.position.set(-0.42, 0.82, 0)
    const shell = createCelMesh({
      geometry: kickShellGeo,
      material: this.materials.getToon({ color: '#4c1d95' }),
      outlineMaterial: outline,
      outlineScale: 1.07,
    })
    const head = new THREE.Mesh(
      kickHeadGeo,
      this.materials.getToon({ color: '#ede9fe' }),
    )
    this.kickDrumGroup.add(shell, head)
    this.rigBody.add(this.kickDrumGroup)

    // Snare drum on stand
    const snareStandGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8))
    const snareStand = new THREE.Mesh(snareStandGeo, standMat)
    snareStand.position.set(-0.22, 0.72, -0.22)
    this.rigBody.add(snareStand)

    const snareGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14))
    this.snareTop = createCelMesh({
      geometry: snareGeo,
      material: this.materials.getToon({ color: '#e2e8f0' }),
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    this.snareTop.position.set(-0.22, 0.98, -0.22)
    this.rigBody.add(this.snareTop)

    // Hi-hat stand and shimmering cymbals (synced to cloudOrigin)
    const hatStandGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 8))
    const hatStand = new THREE.Mesh(hatStandGeo, standMat)
    hatStand.position.set(HIHAT_LOCAL_X, 0.88, HIHAT_LOCAL_Z)
    this.rigBody.add(hatStand)

    const hatGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.28, 0.05, 16))
    this.hihatCymbal = createCelMesh({
      geometry: hatGeo,
      material: this.materials.getToon({ color: '#facc15' }),
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    this.hihatCymbal.position.set(HIHAT_LOCAL_X, HIHAT_LOCAL_Y, HIHAT_LOCAL_Z)
    this.rigBody.add(this.hihatCymbal)
  }

  private buildClausMouse(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const furMat = this.materials.getToon({ color: '#64748b' })
    const innerEarMat = this.materials.getToon({ color: '#f472b6' })
    const visorMat = this.materials.getToon({ color: '#c084fc', emissive: '#a855f7', emissiveIntensity: 0.35 })
    const stickMat = this.materials.getToon({ color: '#fde047' })

    // Torso
    const body = createCelMesh({
      geometry: this.trackGeo(new THREE.CapsuleGeometry(0.24, 0.36, 8, 12)),
      material: this.materials.getToon({ color: '#312e81' }),
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    body.position.set(0.45, 0.96, 0)
    this.clausGroup.add(body)

    // Mouse head + snout facing left (-X)
    const head = createCelMesh({
      geometry: this.trackGeo(new THREE.SphereGeometry(0.26, 14, 12)),
      material: furMat,
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    head.position.set(0.42, 1.46, 0)
    this.clausGroup.add(head)

    const nose = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.06, 8, 6)),
      innerEarMat,
    )
    nose.position.set(0.16, 1.43, 0)
    this.clausGroup.add(nose)

    // Oversized round mouse ears
    const earGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 14))
    earGeo.rotateZ(Math.PI / 2)
    const innerGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12))
    innerGeo.rotateZ(Math.PI / 2)
    for (const zOff of [-0.22, 0.22]) {
      const ear = createCelMesh({
        geometry: earGeo,
        material: furMat,
        outlineMaterial: outline,
        outlineScale: 1.1,
      })
      ear.position.set(0.46, 1.72, zOff)
      const inner = new THREE.Mesh(innerGeo, innerEarMat)
      inner.position.set(0.45, 1.72, zOff)
      this.clausGroup.add(ear, inner)
    }

    // Club DJ visor
    const visor = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.36)),
      visorMat,
    )
    visor.position.set(0.24, 1.5, 0)
    this.clausGroup.add(visor)

    // Animated drumsticks
    const stickGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8))
    stickGeo.rotateZ(Math.PI / 2)
    this.clausLeftStick.position.set(0.26, 1.16, -0.22)
    const stickL = new THREE.Mesh(stickGeo, stickMat)
    stickL.position.x = -0.26
    this.clausLeftStick.add(stickL)

    this.clausRightStick.position.set(0.26, 1.2, 0.22)
    const stickR = new THREE.Mesh(stickGeo, stickMat)
    stickR.position.x = -0.26
    this.clausRightStick.add(stickR)

    this.clausGroup.add(this.clausLeftStick, this.clausRightStick)
    this.rigBody.add(this.clausGroup)
  }

  private buildBootsCat(): void {
    const outline = this.materials.getOutline(INK_COLOR)
    const coatMat = this.materials.getToon({ color: '#1e293b' })
    const bibMat = this.materials.getToon({ color: '#f8fafc' })
    const shadesMat = this.materials.getToon({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.4 })
    const bootMat = this.materials.getToon({ color: '#facc15' })
    const stickMat = this.materials.getToon({ color: '#fde047' })

    // Tuxedo cat torso + white chest bib
    const body = createCelMesh({
      geometry: this.trackGeo(new THREE.CapsuleGeometry(0.25, 0.4, 8, 12)),
      material: coatMat,
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    body.position.set(0.46, 0.98, 0)
    this.bootsGroup.add(body)

    const bib = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16, 0.34, 0.24)),
      bibMat,
    )
    bib.position.set(0.28, 1.0, 0)
    this.bootsGroup.add(bib)

    // Cat head + pointed ears + shades
    const head = createCelMesh({
      geometry: this.trackGeo(new THREE.SphereGeometry(0.26, 14, 12)),
      material: coatMat,
      outlineMaterial: outline,
      outlineScale: 1.08,
    })
    head.position.set(0.42, 1.48, 0)
    this.bootsGroup.add(head)

    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.1, 0.26, 4))
    for (const zOff of [-0.15, 0.15]) {
      const ear = createCelMesh({
        geometry: earGeo,
        material: coatMat,
        outlineMaterial: outline,
        outlineScale: 1.1,
      })
      ear.position.set(0.42, 1.76, zOff)
      this.bootsGroup.add(ear)
    }

    const shades = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.38)),
      shadesMat,
    )
    shades.position.set(0.22, 1.52, 0)
    this.bootsGroup.add(shades)

    // Big yellow stomping boot on the kick pedal
    this.bootsFoot.position.set(0.06, 0.62, 0.18)
    const boot = createCelMesh({
      geometry: this.trackGeo(new THREE.BoxGeometry(0.28, 0.18, 0.18)),
      material: bootMat,
      outlineMaterial: outline,
      outlineScale: 1.1,
    })
    this.bootsFoot.add(boot)
    this.bootsGroup.add(this.bootsFoot)

    // Swishing cat tail with white tip
    this.bootsTail.position.set(0.7, 0.84, 0)
    const tailShaft = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.65, 8)),
      coatMat,
    )
    tailShaft.position.set(0.2, 0.25, 0)
    tailShaft.rotation.z = -0.65
    const tailTip = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.065, 8, 6)),
      bibMat,
    )
    tailTip.position.set(0.4, 0.5, 0)
    this.bootsTail.add(tailShaft, tailTip)
    this.bootsGroup.add(this.bootsTail)

    // Animated drumsticks
    const stickGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8))
    stickGeo.rotateZ(Math.PI / 2)
    this.bootsLeftStick.position.set(0.26, 1.16, -0.22)
    const stickL = new THREE.Mesh(stickGeo, stickMat)
    stickL.position.x = -0.26
    this.bootsLeftStick.add(stickL)

    this.bootsRightStick.position.set(0.26, 1.2, 0.22)
    const stickR = new THREE.Mesh(stickGeo, stickMat)
    stickR.position.x = -0.26
    this.bootsRightStick.add(stickR)

    this.bootsGroup.add(this.bootsLeftStick, this.bootsRightStick)
    this.rigBody.add(this.bootsGroup)
  }

  private buildSummonEffects(): void {
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.42, 0.045, 8, 22))
    this.kickRing = new THREE.Mesh(
      ringGeo,
      this.materials.getBasic({ color: '#f59e0b', transparent: true, opacity: 0.85 }),
    )
    this.kickRing.visible = false
    this.group.add(this.kickRing)

    this.snareWave = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.08, 1.1, 1.4)),
      this.materials.getBasic({ color: '#fb7185', transparent: true, opacity: 0.65 }),
    )
    this.snareWave.visible = false
    this.group.add(this.snareWave)

    this.hatRing = new THREE.Mesh(
      ringGeo,
      this.materials.getBasic({ color: '#38bdf8', transparent: true, opacity: 0.85 }),
    )
    this.hatRing.rotation.x = Math.PI / 2
    this.hatRing.visible = false
    this.group.add(this.hatRing)
  }

  private buildDefeatEffects(): void {
    this.defeatGroup.visible = false
    this.starburst = new THREE.Mesh(
      this.trackGeo(new THREE.IcosahedronGeometry(0.65, 0)),
      this.materials.getBasic({ color: '#fde047', transparent: true, opacity: 0.9 }),
    )
    this.starburst.position.set(0, 0.95, 0)
    this.defeatGroup.add(this.starburst)

    const puffGeo = this.trackGeo(new THREE.SphereGeometry(0.32, 10, 8))
    const puffMat = this.materials.getBasic({ color: '#cbd5e1', transparent: true, opacity: 0.72 })
    for (let i = 0; i < 5; i += 1) {
      const puff = new THREE.Mesh(puffGeo, puffMat)
      this.defeatGroup.add(puff)
      this.smokePuffs.push(puff)
    }

    const partGeo = this.trackGeo(new THREE.SphereGeometry(0.18, 10, 8))
    const partColors = ['#4c1d95', '#facc15', '#38bdf8', '#94a3b8', '#c084fc']
    for (const color of partColors) {
      const part = new THREE.Mesh(partGeo, this.materials.getToon({ color }))
      this.defeatGroup.add(part)
      this.debrisParts.push(part)
    }

    this.group.add(this.defeatGroup)
  }

  // Update rig position, animations, and return the world-space hi-hat origin for storm clouds
  update({
    session,
    rawBeat,
    visibleRightEdgeX,
    leadBeats,
    labels,
  }: {
    session: GameSession
    rawBeat: number
    visibleRightEdgeX: number
    leadBeats: number
    labels: SpriteLabelPool
  }): WorldCloudOrigin | null {
    const activeRun = session.getActiveRun()
    const sections = session.getSong().sections
    const songHasBoss = sections.some((s) => Boolean(s.boss))
    if (!songHasBoss) {
      this.group.visible = false
      return null
    }

    const activeBoss = activeRun.section.boss
    const teasingBoss = !activeBoss ? sections[activeRun.sectionIndex + 1]?.boss : undefined

    const restingX = Math.min(visibleRightEdgeX - 1.1, Math.max(3.6, leadBeats))
    const teaseX = visibleRightEdgeX + 0.55
    let bossX = restingX
    let showNameplate = true

    if (!activeBoss && teasingBoss) {
      bossX = teaseX + Math.sin(rawBeat * Math.PI) * 0.08
      showNameplate = false
    } else if (activeBoss) {
      const prevHasBoss =
        activeRun.sectionIndex > 0 && Boolean(sections[activeRun.sectionIndex - 1]?.boss)
      if (!prevHasBoss && activeRun.attemptNumber === 1) {
        const elapsed = Math.max(0, rawBeat - activeRun.startBeat)
        const t = Math.min(1, elapsed / 1.5)
        const eased = 1 - Math.pow(1 - t, 3)
        bossX = teaseX + (restingX - teaseX) * eased
      }
    } else {
      // Off-screen right for pre-boss storm foreshadowing
      this.group.visible = false
      return { x: visibleRightEdgeX + 1.4, y: HIHAT_LOCAL_Y, z: HIHAT_LOCAL_Z }
    }

    const boss = activeBoss ?? teasingBoss!
    this.group.visible = true
    this.group.position.set(bossX, 0, 0)

    this.clausGroup.visible = boss.id === 'claus'
    this.bootsGroup.visible = boss.id === 'boots'

    // Defeat sequence overrides normal performance animation
    if (session.bossDefeatedAgeSec !== null) {
      this.updateDefeatSequence({
        tSec: session.bossDefeatedAgeSec,
        boss,
        bossX,
        labels,
      })
      return null
    }

    this.rigBody.visible = true
    this.rigBody.position.set(0, 0, 0)
    this.defeatGroup.visible = false

    const kickHit = recentBossHitIntensity(session.pulses, 'kick')
    const snareHit = recentBossHitIntensity(session.pulses, 'snare')
    const hatHit = Math.max(
      recentBossHitIntensity(session.pulses, 'hihat-closed'),
      recentBossHitIntensity(session.pulses, 'hihat-open'),
    )
    const grooveBob = Math.sin(rawBeat * Math.PI * 2) * 0.05

    // Spin wheels backwards as the rig rolls ahead of the bunny
    const wheelAngle = -rawBeat * 2.4
    for (const wheel of this.wheels) {
      wheel.rotation.z = wheelAngle
    }

    this.trimStrip.material = this.materials.getBasic({
      color: kickHit > 0.1 ? '#f59e0b' : '#38bdf8',
    })
    this.kickDrumGroup.scale.setScalar(1 + kickHit * 0.14)
    this.snareTop.material = this.materials.getToon({
      color: snareHit > 0.1 ? '#fbbf24' : '#e2e8f0',
      emissive: snareHit > 0.1 ? '#f59e0b' : '#000000',
      emissiveIntensity: snareHit > 0.1 ? 0.45 : 0,
    })
    this.hihatCymbal.material = this.materials.getToon({
      color: hatHit > 0.1 ? '#38bdf8' : '#facc15',
      emissive: hatHit > 0.1 ? '#38bdf8' : '#000000',
      emissiveIntensity: hatHit > 0.1 ? 0.55 : 0,
    })
    this.hihatCymbal.position.y = HIHAT_LOCAL_Y - hatHit * 0.04

    // Groove bounce and drumstick strikes
    this.clausGroup.position.y = grooveBob
    this.clausLeftStick.rotation.z = snareHit * 0.55 - 0.15
    this.clausRightStick.rotation.z = hatHit * 0.55 - 0.1

    this.bootsGroup.position.y = grooveBob
    this.bootsTail.rotation.z = Math.sin(rawBeat * Math.PI * 2) * 0.22
    this.bootsFoot.position.y = 0.62 - kickHit * 0.09
    this.bootsLeftStick.rotation.z = snareHit * 0.55 - 0.15
    this.bootsRightStick.rotation.z = hatHit * 0.55 - 0.1

    // Summon shockwave visuals + floating callout sprites
    this.updateSummonEffects({ kickHit, snareHit, hatHit, bossX, labels })

    // Kick drumhead badge ("4/4" or "CATS") + floating boss nameplate
    const theme = getBossVisualTheme(boss.id)
    labels.place({
      spec: {
        text: theme.kickBadgeText,
        color: '#7c3aed',
        fontSizePx: 20,
      },
      x: bossX - 0.42,
      y: 0.82,
      z: 0.36,
      worldHeight: 0.2,
    })

    if (showNameplate) {
      labels.place({
        spec: {
          text: `${boss.name.toUpperCase()} · ${boss.subtitle.toUpperCase()}`,
          color: '#f5d0fe',
          bgColor: 'rgba(30, 27, 75, 0.9)',
          borderColor: 'rgba(192, 132, 252, 0.8)',
          fontSizePx: 20,
          pill: true,
        },
        x: bossX + 0.1,
        y: 2.28 + grooveBob * 0.5,
        z: 0.25,
        worldHeight: 0.28,
      })
    }

    return {
      x: bossX + HIHAT_LOCAL_X,
      y: HIHAT_LOCAL_Y,
      z: HIHAT_LOCAL_Z,
    }
  }

  private updateSummonEffects({
    kickHit,
    snareHit,
    hatHit,
    bossX,
    labels,
  }: {
    kickHit: number
    snareHit: number
    hatHit: number
    bossX: number
    labels: SpriteLabelPool
  }): void {
    if (kickHit > 0.02) {
      const p = 1 - kickHit
      this.kickRing.visible = true
      this.kickRing.position.set(-0.6 - p * 1.1, 0.55, 0)
      this.kickRing.scale.setScalar(0.55 + p * 0.95)
      labels.place({
        spec: { text: 'KICK!', color: '#fde047', fontSizePx: 22 },
        x: bossX - 0.45,
        y: 1.55 + p * 0.32,
        z: 0.4,
        worldHeight: 0.26,
        opacity: kickHit,
      })
    } else {
      this.kickRing.visible = false
    }

    if (snareHit > 0.02) {
      const p = 1 - snareHit
      this.snareWave.visible = true
      this.snareWave.position.set(-0.55 - p * 1.15, 0.65, 0)
      labels.place({
        spec: { text: 'SNARE!', color: '#fda4af', fontSizePx: 22 },
        x: bossX - 0.22,
        y: 1.7 + p * 0.32,
        z: 0.4,
        worldHeight: 0.26,
        opacity: snareHit,
      })
    } else {
      this.snareWave.visible = false
    }

    if (hatHit > 0.02) {
      const p = 1 - hatHit
      this.hatRing.visible = true
      this.hatRing.position.set(HIHAT_LOCAL_X, HIHAT_LOCAL_Y + p * 0.4, HIHAT_LOCAL_Z)
      this.hatRing.scale.setScalar(0.5 + p * 0.85)
      labels.place({
        spec: { text: 'HAT!', color: '#bae6fd', fontSizePx: 22 },
        x: bossX + HIHAT_LOCAL_X,
        y: 1.85 + p * 0.32,
        z: 0.4,
        worldHeight: 0.26,
        opacity: hatHit,
      })
    } else {
      this.hatRing.visible = false
    }
  }

  private updateDefeatSequence({
    tSec,
    boss,
    bossX,
    labels,
  }: {
    tSec: number
    boss: BossIdentity
    bossX: number
    labels: SpriteLabelPool
  }): void {
    this.kickRing.visible = false
    this.snareWave.visible = false
    this.hatRing.visible = false

    const grimaceDuration = 0.85
    const theme = getBossVisualTheme(boss.id)

    if (tSec < grimaceDuration) {
      this.rigBody.visible = true
      this.defeatGroup.visible = false
      const shakeX = Math.sin(tSec * 72) * (0.06 + tSec * 0.09)
      const shakeY = Math.cos(tSec * 58) * 0.04
      this.rigBody.position.set(shakeX, shakeY, 0)

      labels.place({
        spec: {
          text: theme.defeatSpeech,
          color: '#dc2626',
          bgColor: '#ffffff',
          borderColor: '#0f172a',
          fontSizePx: 22,
          pill: true,
        },
        x: bossX + 0.3,
        y: 2.35,
        z: 0.4,
        worldHeight: 0.32,
      })
      return
    }

    this.rigBody.visible = false
    const boomT = tSec - grimaceDuration
    if (boomT > 2.6) {
      this.defeatGroup.visible = false
      return
    }

    this.defeatGroup.visible = true
    const flashAlpha = Math.max(0, 1 - boomT / 0.65)
    this.starburst.visible = flashAlpha > 0.01
    this.starburst.scale.setScalar(0.6 + boomT * 2.8)
    this.starburst.rotation.set(boomT * 3.2, boomT * 2.4, boomT * 1.6)

    const puffDirs = [
      [-0.8, 0.9, 0.2],
      [0.7, 1.0, -0.2],
      [-0.15, 1.35, 0.3],
      [0.95, 0.55, 0.15],
      [-0.95, 0.48, -0.25],
    ] as const
    const smokeScale = Math.max(0.05, (1 - boomT / 2.2) * (0.8 + boomT * 0.7))
    this.smokePuffs.forEach((puff, idx) => {
      const [vx, vy, vz] = puffDirs[idx]
      puff.position.set(vx * boomT * 1.2, 0.7 + vy * boomT * 1.1, vz * boomT)
      puff.scale.setScalar(smokeScale)
    })

    const debrisDirs = [
      [-1.4, 2.3, 0.4],
      [1.2, 2.5, -0.35],
      [-0.8, 2.8, 0.25],
      [1.6, 1.9, -0.2],
      [-1.7, 1.7, 0.5],
    ] as const
    const gravity = 3.2
    this.debrisParts.forEach((part, idx) => {
      const [vx, vy, vz] = debrisDirs[idx]
      const py = Math.max(0.15, 0.8 + vy * boomT - 0.5 * gravity * boomT * boomT)
      part.position.set(vx * boomT, py, vz * boomT)
      part.rotation.set(boomT * 6, boomT * 5, idx)
      part.scale.setScalar(Math.max(0.05, 1 - boomT / 2.4))
    })

    labels.place({
      spec: {
        text: `${boss.name.toUpperCase()} DEFEATED!`,
        color: '#fde047',
        bgColor: 'rgba(15, 23, 42, 0.9)',
        borderColor: '#f59e0b',
        fontSizePx: 26,
        pill: true,
      },
      x: bossX,
      y: 1.9 + boomT * 0.45,
      z: 0.45,
      worldHeight: 0.36,
      opacity: Math.max(0, 1 - boomT / 2.2),
    })
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose()
    }
    this.geometries.length = 0
  }
}
