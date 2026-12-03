import type { BossIdentity } from '../../music-core'

export interface RenderBossCharacterParams {
  readonly ctx: CanvasRenderingContext2D
  readonly grooveBob: number
  readonly snareHit: number
  readonly hatHit: number
  readonly kickHit: number
}

export interface BossVisualTheme {
  readonly kickBadgeText: string
  readonly defeatSpeech: string
}

// Per-boss visual details shared between the drum kit and defeat sequence
export function getBossVisualTheme(bossId: BossIdentity['id']): BossVisualTheme {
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

// Dispatch to the matching boss character renderer
export function renderBossCharacter({
  bossId,
  params,
}: {
  readonly bossId: BossIdentity['id']
  readonly params: RenderBossCharacterParams
}): void {
  if (bossId === 'boots') {
    renderBootsCat(params)
  } else if (bossId === 'claus') {
    renderClausMouse(params)
  }
}

// Draw Boots the Cat: tuxedo coat, pointed ears, shades, big yellow stomping boots, and drumsticks
export function renderBootsCat({
  ctx,
  grooveBob,
  snareHit,
  hatHit,
  kickHit,
}: RenderBossCharacterParams): void {
  const baseX = 36
  const baseY = -42 + grooveBob

  // Swishing tuxedo cat tail with a crisp white tip behind the throne
  const tailTipX = baseX + 46
  const tailTipY = baseY - 50 - grooveBob * 1.4
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX + 18, baseY - 12)
  ctx.quadraticCurveTo(baseX + 54, baseY - 16, tailTipX, tailTipY)
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(tailTipX, tailTipY, 4.5, 0, Math.PI * 2)
  ctx.fill()

  // Seated cat leg reaching forward to stomp the bass-drum kick pedal
  const stomp = kickHit
  const footX = -6 - stomp * 6
  const footY = -45 + stomp * 5
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 8.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(baseX - 8, baseY - 8)
  ctx.quadraticCurveTo(12, baseY - 18 - stomp * 5, footX + 8, footY - 6)
  ctx.stroke()

  // Big yellow/amber stomping boot slamming the kick pedal on every kick call hit
  ctx.save()
  ctx.translate(footX, footY)
  ctx.rotate(-0.2 + stomp * 0.42)
  // Boot shaft
  ctx.fillStyle = stomp > 0.1 ? '#facc15' : '#f59e0b'
  ctx.strokeStyle = '#fef3c7'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.roundRect(1, -15, 11, 14, 3)
  ctx.fill()
  ctx.stroke()
  // Chunky toe & heel
  ctx.beginPath()
  ctx.roundRect(-13, -5, 25, 10, 4)
  ctx.fill()
  ctx.stroke()
  // Dark tread sole + bright lace accent
  ctx.fillStyle = '#78350f'
  ctx.fillRect(-13, 3, 25, 3.2)
  ctx.strokeStyle = '#fef08a'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(3, -11)
  ctx.lineTo(8, -11)
  ctx.moveTo(3, -7)
  ctx.lineTo(8, -7)
  ctx.stroke()
  ctx.restore()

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

  // Tuxedo cat torso: sleek charcoal coat with a crisp white chest bib
  ctx.fillStyle = '#1e293b'
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(baseX, baseY - 22, 21, 26, 0.08, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.moveTo(baseX - 14, baseY - 40)
  ctx.lineTo(baseX - 2, baseY - 42)
  ctx.lineTo(baseX - 11, baseY - 12)
  ctx.closePath()
  ctx.fill()

  // Gold collar accent at the neckline
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(baseX - 16, baseY - 42)
  ctx.lineTo(baseX + 8, baseY - 40)
  ctx.stroke()

  // Head positioned slightly forward, facing left toward the player
  const headX = baseX - 4
  const headY = baseY - 58 - kickHit * 2

  // Pointed cat ears (back ear then front ear) with pink inner triangles
  const ears = [
    { tipX: headX + 16, tipY: headY - 36, leftX: headX + 2, rightX: headX + 22 },
    { tipX: headX - 10, tipY: headY - 38, leftX: headX - 20, rightX: headX + 2 },
  ]
  for (const ear of ears) {
    ctx.fillStyle = '#1e293b'
    ctx.strokeStyle = '#94a3b8'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(ear.leftX, headY - 12)
    ctx.lineTo(ear.tipX, ear.tipY)
    ctx.lineTo(ear.rightX, headY - 12)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#fb7185'
    ctx.beginPath()
    ctx.moveTo((ear.leftX + ear.tipX) * 0.5, headY - 15)
    ctx.lineTo(ear.tipX, ear.tipY + 7)
    ctx.lineTo((ear.rightX + ear.tipX) * 0.5, headY - 15)
    ctx.closePath()
    ctx.fill()
  }

  // Tuxedo cat head with white muzzle & cheeks facing left
  ctx.fillStyle = '#1e293b'
  ctx.strokeStyle = '#cbd5e1'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.ellipse(headX, headY, 21, 18, -0.04, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.ellipse(headX - 12, headY + 6, 12, 9, -0.1, 0, Math.PI * 2)
  ctx.fill()

  // Cute pink triangle cat nose & crisp whiskers
  ctx.fillStyle = '#fb7185'
  ctx.beginPath()
  ctx.moveTo(headX - 22, headY + 2)
  ctx.lineTo(headX - 17, headY + 2)
  ctx.lineTo(headX - 19.5, headY + 6)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(headX - 21, headY + 6)
  ctx.lineTo(headX - 36, headY + 3)
  ctx.moveTo(headX - 21, headY + 9)
  ctx.lineTo(headX - 35, headY + 11)
  ctx.stroke()

  // Cool dark shades with amber frame and cyan lens glint
  ctx.fillStyle = '#020617'
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(headX - 22, headY - 10, 22, 10, 3)
  ctx.fill()
  ctx.stroke()

  // Temple arm of the shades extending back
  ctx.strokeStyle = '#f59e0b'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.moveTo(headX, headY - 6)
  ctx.lineTo(headX + 16, headY - 8)
  ctx.stroke()

  // Diagonal reflection sheen on the shades
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.moveTo(headX - 18, headY - 2)
  ctx.lineTo(headX - 12, headY - 8)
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

  // White tuxedo paws gripping the sticks
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(baseX - 15, baseY - 26, 4.5, 0, Math.PI * 2)
  ctx.arc(baseX - 11, baseY - 32, 4.5, 0, Math.PI * 2)
  ctx.fill()
}

// Draw Claus the Mouse: big round ears, DJ headphones, whiskers, and animated drumsticks
export function renderClausMouse({
  ctx,
  grooveBob,
  snareHit,
  hatHit,
  kickHit,
}: RenderBossCharacterParams): void {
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
