import type { DrumVoice } from '../../music-core'
import type { ActionPulse, GameSession } from '../gameSession'

export interface RenderBossRigParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly groundY: number
  readonly runnerX: number
  readonly pixelsPerBeat: number
  readonly leadBeats?: number
  readonly session: GameSession
  readonly rawBeat: number
}

// Compute recent hit intensity (0..1) for a specific drum voice from Claus's active call pulses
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

// Hi-hat cymbal offset relative to Claus's rig anchor (bossX, groundY)
const BOSS_HIHAT_OFFSET_X = -56
const BOSS_HIHAT_OFFSET_Y = -94

interface BossRigLayout {
  readonly bossX: number
  readonly showNameplate: boolean
  readonly activeBoss: NonNullable<ReturnType<GameSession['getActiveRun']>['section']['boss']> | undefined
  readonly teasingBoss: NonNullable<ReturnType<GameSession['getActiveRun']>['section']['boss']> | undefined
}

// Shared rig position calculation so the boss visual and hi-hat cloud origin stay locked together
function computeBossRigLayout({
  width,
  runnerX,
  pixelsPerBeat,
  leadBeats = 4,
  session,
  rawBeat,
}: Omit<RenderBossRigParams, 'ctx' | 'groundY'>): BossRigLayout {
  const activeRun = session.getActiveRun()
  const sections = session.getSong().sections

  const activeBoss = activeRun.section.boss
  const teasingBoss = !activeBoss ? sections[activeRun.sectionIndex + 1]?.boss : undefined

  // Place Claus `leadBeats` ahead of the hero (1 bar, 2 bars, or 4 bars) clamped inside the right edge
  const restingX = Math.min(
    width - 115,
    Math.max(runnerX + 360, runnerX + leadBeats * pixelsPerBeat),
  )
  const teaseX = width + 36
  let bossX = restingX
  let showNameplate = true

  if (!activeBoss && teasingBoss) {
    // Keep only the front edge of the rig peeking in from the right so retries never pop him off-screen
    bossX = teaseX + Math.sin(rawBeat * Math.PI) * 4
    showNameplate = false
  } else if (activeBoss) {
    // Wheel fully onto screen only after passing into the first boss section
    const prevHasBoss =
      activeRun.sectionIndex > 0 && Boolean(sections[activeRun.sectionIndex - 1]?.boss)
    if (!prevHasBoss && activeRun.attemptNumber === 1) {
      const entranceBeats = 1.5
      const elapsed = Math.max(0, rawBeat - activeRun.startBeat)
      const t = Math.min(1, elapsed / entranceBeats)
      const eased = 1 - Math.pow(1 - t, 3)
      bossX = teaseX + (restingX - teaseX) * eased
    }
  } else {
    // Earlier pre-boss foreshadowing: Claus sits just off-screen right
    bossX = width + 100
    showNameplate = false
  }

  return { bossX, showNameplate, activeBoss, teasingBoss }
}

// Compute the screen-space position of Claus's hi-hat cymbal (on-screen, peeking, or off-screen right)
export function computeBossHiHatOrigin({
  width,
  groundY,
  runnerX,
  pixelsPerBeat,
  leadBeats = 4,
  session,
  rawBeat,
}: Omit<RenderBossRigParams, 'ctx'>): { readonly x: number; readonly y: number } | undefined {
  const songHasBoss = session.getSong().sections.some((s) => Boolean(s.boss))
  if (!songHasBoss) {
    return undefined
  }
  const { bossX } = computeBossRigLayout({
    width,
    runnerX,
    pixelsPerBeat,
    leadBeats,
    session,
    rawBeat,
  })
  return {
    x: bossX + BOSS_HIHAT_OFFSET_X,
    y: groundY + BOSS_HIHAT_OFFSET_Y,
  }
}

// Render Claus the Mouse seated at his house drum kit on a rolling wheeled rig
export function renderTraversalBossRig({
  ctx,
  width,
  groundY,
  runnerX,
  pixelsPerBeat,
  leadBeats = 4,
  session,
  rawBeat,
}: RenderBossRigParams): void {
  const { bossX, showNameplate, activeBoss, teasingBoss } = computeBossRigLayout({
    width,
    runnerX,
    pixelsPerBeat,
    leadBeats,
    session,
    rawBeat,
  })
  if (!activeBoss && !teasingBoss) {
    return
  }

  const boss = activeBoss ?? teasingBoss!
  const kickHit = recentBossHitIntensity(session.pulses, 'kick')
  const snareHit = recentBossHitIntensity(session.pulses, 'snare')
  const hatHit = Math.max(
    recentBossHitIntensity(session.pulses, 'hihat-closed'),
    recentBossHitIntensity(session.pulses, 'hihat-open'),
  )
  const grooveBob = Math.sin(rawBeat * Math.PI * 2) * 3.5

  ctx.save()
  ctx.translate(bossX, groundY)

  // Cartoon defeat sequence: shocked grimace + rig shake, then starburst explosion & flying parts
  if (session.bossDefeatedAgeSec !== null) {
    renderBossDefeatSequence({
      ctx,
      tSec: session.bossDefeatedAgeSec,
      rawBeat,
      bossName: boss.name,
    })
    ctx.restore()
    return
  }

  // Render summon shockwaves radiating from the rig on each boss call hit
  renderSummonEffects({ ctx, kickHit, snareHit, hatHit })

  // Draw rolling wheeled platform (moving backwards ahead of the hero)
  renderWheeledPlatform({ ctx, rawBeat, kickHit })

  // Draw Claus the Mouse seated behind the kit (facing left toward the player)
  renderClausMouse({ ctx, grooveBob, snareHit, hatHit, kickHit })

  // Draw the house drum kit in front of Claus
  renderBossDrumKit({ ctx, kickHit, snareHit, hatHit })

  // Floating nameplate above Claus once he has wheeled onto the stage
  if (showNameplate) {
    renderBossNameplate({ ctx, name: boss.name, subtitle: boss.subtitle, y: -162 + grooveBob * 0.4 })
  }

  ctx.restore()
}

// Draw the rolling wagon/tank chassis with spinning spoked wheels
function renderWheeledPlatform({
  ctx,
  rawBeat,
  kickHit,
}: {
  ctx: CanvasRenderingContext2D
  rawBeat: number
  kickHit: number
}): void {
  const deckY = -28 - kickHit * 2.5

  // Soft ground shadow under the rolling rig
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)'
  ctx.beginPath()
  ctx.ellipse(0, 3, 96, 10, 0, 0, Math.PI * 2)
  ctx.fill()

  // Main wheeled deck body
  ctx.fillStyle = '#1e293b'
  ctx.strokeStyle = '#a855f7'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(-92, deckY - 14, 184, 24, 10)
  ctx.fill()
  ctx.stroke()

  // Neon house-club trim strip along the deck
  ctx.fillStyle = kickHit > 0.1 ? '#f59e0b' : '#38bdf8'
  ctx.globalAlpha = 0.75 + kickHit * 0.25
  ctx.fillRect(-82, deckY - 4, 164, 4)
  ctx.globalAlpha = 1

  // Two chunky wheels rotating as the rig rolls backwards to the right
  const wheelAngle = rawBeat * 2.4
  for (const wx of [-56, 56]) {
    ctx.save()
    ctx.translate(wx, -16)
    ctx.rotate(wheelAngle)
    ctx.fillStyle = '#0f172a'
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.arc(0, 0, 16, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Wheel spokes
    ctx.strokeStyle = '#c084fc'
    ctx.lineWidth = 2
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * -12, Math.sin(a) * -12)
      ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12)
      ctx.stroke()
    }

    ctx.fillStyle = '#fde047'
    ctx.beginPath()
    ctx.arc(0, 0, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

// Draw Claus the Mouse: big round ears, DJ headphones, whiskers, and animated drumsticks
function renderClausMouse({
  ctx,
  grooveBob,
  snareHit,
  hatHit,
  kickHit,
}: {
  ctx: CanvasRenderingContext2D
  grooveBob: number
  snareHit: number
  hatHit: number
  kickHit: number
}): void {
  const baseX = 36
  const baseY = -42 + grooveBob

  // Curled mouse tail waving behind the throne
  ctx.strokeStyle = '#f472b6'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX + 20, baseY - 12)
  ctx.quadraticCurveTo(baseX + 50, baseY - 22, baseX + 42, baseY - 44 - grooveBob)
  ctx.stroke()

  // Claus's seated leg + foot stomping the bass-drum kick pedal on every kick call hit
  const stomp = kickHit
  const footX = -6 - stomp * 6
  const footY = -44 + stomp * 5
  ctx.strokeStyle = '#6d28d9'
  ctx.lineWidth = 8
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX - 8, baseY - 8)
  ctx.quadraticCurveTo(10, baseY - 18 - stomp * 5, footX + 6, footY - 4)
  ctx.stroke()

  // Pink cartoon mouse sneaker/paw pressing the kick pedal
  ctx.fillStyle = '#f472b6'
  ctx.strokeStyle = '#fce7f3'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(footX, footY, 10, 5.5, -0.25 + stomp * 0.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Hinged kick-drum pedal plate & beater arm swinging into the bass drum
  ctx.strokeStyle = stomp > 0.1 ? '#fde047' : '#cbd5e1'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(footX + 9, -41)
  ctx.lineTo(footX - 9, -45 + stomp * 5)
  ctx.stroke()

  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(-12, -43)
  ctx.lineTo(-15 - stomp * 6, -59)
  ctx.stroke()
  ctx.fillStyle = stomp > 0.1 ? '#fde047' : '#f8fafc'
  ctx.beginPath()
  ctx.arc(-15 - stomp * 6, -60, 4, 0, Math.PI * 2)
  ctx.fill()

  // Mouse torso (purple house-DJ hoodie)
  ctx.fillStyle = '#7c3aed'
  ctx.strokeStyle = '#e9d5ff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(baseX, baseY - 22, 22, 26, 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Head positioned slightly forward, facing left toward the player
  const headX = baseX - 4
  const headY = baseY - 58 - kickHit * 2

  // Big round mouse ears (back ear then front ear)
  for (const ear of [
    { x: headX + 16, y: headY - 22, r: 17 },
    { x: headX - 8, y: headY - 24, r: 16 },
  ]) {
    ctx.fillStyle = '#94a3b8'
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(ear.x, ear.y, ear.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#f472b6'
    ctx.beginPath()
    ctx.arc(ear.x, ear.y, ear.r * 0.58, 0, Math.PI * 2)
    ctx.fill()
  }

  // Mouse head + pointed snout facing left
  ctx.fillStyle = '#cbd5e1'
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(headX, headY, 21, 18, -0.05, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(headX - 16, headY - 6)
  ctx.lineTo(headX - 31, headY + 2)
  ctx.lineTo(headX - 15, headY + 11)
  ctx.closePath()
  ctx.fill()

  // Pink nose, expressive eye, and whiskers
  ctx.fillStyle = '#fb7185'
  ctx.beginPath()
  ctx.arc(headX - 31, headY + 2, 4, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(headX - 10, headY - 4, 3.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(headX - 11, headY - 5, 1.1, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#475569'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(headX - 24, headY + 5)
  ctx.lineTo(headX - 37, headY + 3)
  ctx.moveTo(headX - 24, headY + 8)
  ctx.lineTo(headX - 36, headY + 11)
  ctx.stroke()

  // House-DJ headphone band + glowing earcup
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(headX + 2, headY - 4, 21, -Math.PI * 0.78, -Math.PI * 0.12)
  ctx.stroke()

  ctx.fillStyle = '#0284c7'
  ctx.strokeStyle = '#7dd3fc'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(headX + 6, headY + 1, 7, 10, 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Animated drumsticks swinging down toward snare and hi-hat on call hits
  const snareSwing = snareHit * 0.65
  const hatSwing = hatHit * 0.6
  ctx.strokeStyle = '#fde68a'
  ctx.lineWidth = 3.2
  ctx.lineCap = 'round'

  // Left-hand stick (aimed at snare)
  ctx.beginPath()
  ctx.moveTo(baseX - 14, baseY - 26)
  ctx.lineTo(baseX - 52, baseY - 38 + snareSwing * 28)
  ctx.stroke()

  // Right-hand stick (aimed at hi-hat)
  ctx.beginPath()
  ctx.moveTo(baseX - 10, baseY - 32)
  ctx.lineTo(baseX - 66, baseY - 64 + hatSwing * 26)
  ctx.stroke()
}

// Draw Claus's house drum kit: kick drum, snare on stand, and hi-hat cymbals
function renderBossDrumKit({
  ctx,
  kickHit,
  snareHit,
  hatHit,
}: {
  ctx: CanvasRenderingContext2D
  kickHit: number
  snareHit: number
  hatHit: number
}): void {
  const deckTop = -42

  // Hi-hat stand and shimmering top/bottom cymbals
  const hatX = -56
  const hatY = deckTop - 52 + hatHit * 3
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(hatX, deckTop)
  ctx.lineTo(hatX, hatY - 6)
  ctx.stroke()

  ctx.fillStyle = hatHit > 0.1 ? '#38bdf8' : '#facc15'
  ctx.strokeStyle = '#fef08a'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.ellipse(hatX, hatY, 20 + hatHit * 3, 4.5, -0.06, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Snare drum on stand (flashes cyan/amber on hit)
  const snareX = -22
  const snareY = deckTop - 32 + snareHit * 2
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(snareX, deckTop)
  ctx.lineTo(snareX, snareY + 8)
  ctx.stroke()

  ctx.fillStyle = snareHit > 0.1 ? '#fbbf24' : '#e2e8f0'
  ctx.strokeStyle = snareHit > 0.1 ? '#fef08a' : '#38bdf8'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(snareX - 16, snareY - 7, 32, 13, 4)
  ctx.fill()
  ctx.stroke()

  // Front kick drum facing left/viewer with pulsing house drumhead
  const kickScale = 1 + kickHit * 0.12
  ctx.save()
  ctx.translate(-34, deckTop - 20)
  ctx.scale(kickScale, kickScale)
  ctx.fillStyle = '#4c1d95'
  ctx.strokeStyle = kickHit > 0.1 ? '#fde047' : '#c084fc'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(0, 0, 22, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = kickHit > 0.1 ? '#fef3c7' : '#ede9fe'
  ctx.beginPath()
  ctx.arc(-4, 0, 14, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#7c3aed'
  ctx.font = '800 9px ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('4/4', -4, 3)
  ctx.restore()
}

// Render visual summon bursts, impact rings, and floating voice labels on each call beat
function renderSummonEffects({
  ctx,
  kickHit,
  snareHit,
  hatHit,
}: {
  ctx: CanvasRenderingContext2D
  kickHit: number
  snareHit: number
  hatHit: number
}): void {
  // Kick cracks the earth: glowing shockwave arc + pulsing ring + KICK! call flash
  if (kickHit > 0.02) {
    const progress = 1 - kickHit
    ctx.save()
    ctx.strokeStyle = '#f59e0b'
    ctx.globalAlpha = kickHit * 0.95
    ctx.lineWidth = 5 * kickHit + 1.5
    ctx.beginPath()
    ctx.arc(-60 - progress * 105, 0, 20 + progress * 40, Math.PI, Math.PI * 2)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(-34, -62, 24 + progress * 34, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#fde047'
    ctx.font = '900 13px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('KICK!', -34, -96 - progress * 18)
    ctx.restore()
  }

  // Snare summons a barrier wave + bright impact ring + SNARE! call flash
  if (snareHit > 0.02) {
    const progress = 1 - snareHit
    ctx.save()
    ctx.strokeStyle = '#fb7185'
    ctx.globalAlpha = snareHit * 0.95
    ctx.lineWidth = 4
    const x = -52 - progress * 105
    ctx.beginPath()
    ctx.moveTo(x, -96)
    ctx.lineTo(x - 12, -48)
    ctx.lineTo(x, -4)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(-22, -74, 16 + progress * 30, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#fda4af'
    ctx.font = '900 13px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('SNARE!', -22, -110 - progress * 18)
    ctx.restore()
  }

  // Hi-hat summons a rain cloud puff + cymbal flash ring + HAT! call flash
  if (hatHit > 0.02) {
    const progress = 1 - hatHit
    ctx.save()
    ctx.fillStyle = '#38bdf8'
    ctx.globalAlpha = hatHit * 0.85
    const cy = -112 - progress * 80
    ctx.beginPath()
    ctx.arc(-68, cy, 15 + progress * 9, 0, Math.PI * 2)
    ctx.arc(-52, cy - 6, 13 + progress * 7, 0, Math.PI * 2)
    ctx.arc(-82, cy - 2, 11 + progress * 6, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = '#7dd3fc'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(-56, -94, 16 + progress * 26, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#bae6fd'
    ctx.font = '900 13px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('HAT!', -56, -124 - progress * 18)
    ctx.restore()
  }
}

// Render a compact floating nameplate above the boss
function renderBossNameplate({
  ctx,
  name,
  subtitle,
  y,
}: {
  ctx: CanvasRenderingContext2D
  name: string
  subtitle: string
  y: number
}): void {
  ctx.save()
  const label = `${name.toUpperCase()} · ${subtitle.toUpperCase()}`
  ctx.font = '800 11px ui-sans-serif, system-ui, sans-serif'
  const textW = ctx.measureText(label).width
  const padX = 12
  const w = textW + padX * 2
  const h = 24

  ctx.fillStyle = 'rgba(30, 27, 75, 0.88)'
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(-w * 0.5, y, w, h, 999)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f5d0fe'
  ctx.textAlign = 'center'
  ctx.fillText(label, 0, y + 15.5)
  ctx.restore()
}

// Render Claus's cartoon defeat: 0.85s shocked grimace + shake, followed by a classic explosion
function renderBossDefeatSequence({
  ctx,
  tSec,
  rawBeat,
  bossName,
}: {
  ctx: CanvasRenderingContext2D
  tSec: number
  rawBeat: number
  bossName: string
}): void {
  const grimaceDuration = 0.85

  if (tSec < grimaceDuration) {
    // Rig shakes violently while Claus throws a horrified look of defeat
    const shakeX = Math.sin(tSec * 72) * (5 + tSec * 8)
    const shakeY = Math.cos(tSec * 58) * 3
    ctx.save()
    ctx.translate(shakeX, shakeY)
    renderWheeledPlatform({ ctx, rawBeat, kickHit: 0 })
    renderClausMouse({ ctx, grooveBob: 0, snareHit: 0, hatHit: 0, kickHit: 0 })
    renderBossDrumKit({ ctx, kickHit: 0, snareHit: 0, hatHit: 0 })

    // Overlay cartoon X-eyes, grimace, sweat drops, and panic speech bubble
    const headX = 32
    const headY = -100
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(headX - 14, headY - 8)
    ctx.lineTo(headX - 6, headY)
    ctx.moveTo(headX - 6, headY - 8)
    ctx.lineTo(headX - 14, headY)
    ctx.stroke()

    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(headX - 18, headY + 9, 5, Math.PI * 1.1, Math.PI * 1.9)
    ctx.stroke()

    // Comic speech bubble above Claus
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(-52, -184, 152, 30, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#dc2626'
    ctx.font = '900 12px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('NOOO! MY 4/4!!', 24, -165)
    ctx.restore()
    return
  }

  const boomT = tSec - grimaceDuration
  if (boomT > 2.6) {
    // Linger a small fading smoke wisp after the explosion settles
    const wispAlpha = Math.max(0, 1 - (boomT - 2.6) / 1.4)
    if (wispAlpha > 0.01) {
      ctx.save()
      ctx.globalAlpha = wispAlpha * 0.35
      ctx.fillStyle = '#94a3b8'
      ctx.beginPath()
      ctx.arc(0, -34 - (boomT - 2.6) * 18, 18, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    return
  }

  // Jagged comic starburst flash
  const flashAlpha = Math.max(0, 1 - boomT / 0.65)
  if (flashAlpha > 0.01) {
    const outerR = 45 + boomT * 195
    const innerR = outerR * 0.52
    const spikes = 12
    ctx.save()
    ctx.translate(0, -68)
    ctx.globalAlpha = flashAlpha
    ctx.fillStyle = '#fde047'
    ctx.strokeStyle = '#f97316'
    ctx.lineWidth = 4
    ctx.beginPath()
    for (let i = 0; i < spikes * 2; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR
      const a = (i * Math.PI) / spikes + boomT * 1.4
      if (i === 0) {
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
      } else {
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Billowing cartoon smoke puffs
  const smokeAlpha = Math.max(0, 1 - boomT / 1.9)
  const puffs = [
    { vx: -58, vy: -72, r: 26 },
    { vx: 48, vy: -84, r: 30 },
    { vx: -12, vy: -108, r: 34 },
    { vx: 72, vy: -42, r: 22 },
    { vx: -76, vy: -36, r: 24 },
  ]
  ctx.save()
  ctx.globalAlpha = smokeAlpha * 0.78
  ctx.fillStyle = '#cbd5e1'
  for (const puff of puffs) {
    ctx.beginPath()
    ctx.arc(puff.vx * boomT * 1.1, -55 + puff.vy * boomT * 0.9, puff.r + boomT * 16, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // Flying drum pieces and wheels arcing under gravity
  const gravity = 240
  const debris = [
    { vx: -115, vy: -190, color: '#4c1d95', r: 16 },
    { vx: 95, vy: -210, color: '#facc15', r: 13 },
    { vx: -65, vy: -235, color: '#38bdf8', r: 10 },
    { vx: 130, vy: -155, color: '#94a3b8', r: 14 },
    { vx: -140, vy: -145, color: '#c084fc', r: 12 },
  ]
  ctx.save()
  ctx.globalAlpha = Math.max(0, 1 - boomT / 2.2)
  for (const piece of debris) {
    const px = piece.vx * boomT
    const py = -65 + piece.vy * boomT + 0.5 * gravity * boomT * boomT
    ctx.save()
    ctx.translate(px, Math.min(0, py))
    ctx.rotate(boomT * 8)
    ctx.fillStyle = piece.color
    ctx.strokeStyle = '#f8fafc'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, piece.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Victory shout text rising from the cartoon explosion
  ctx.globalAlpha = Math.max(0, 1 - boomT / 2.1)
  ctx.fillStyle = '#fde047'
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 4
  ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif'
  ctx.textAlign = 'center'
  const bannerText = `${bossName.toUpperCase()} DEFEATED!`
  ctx.strokeText(bannerText, 0, -135 - boomT * 26)
  ctx.fillText(bannerText, 0, -135 - boomT * 26)
  ctx.restore()
}
