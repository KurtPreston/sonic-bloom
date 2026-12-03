import {
  TIMING_WINDOW_PRESETS,
  msToBeats,
  type DrumVoice,
  type SongSection,
  type TimingPresetId,
} from '../../music-core'

// Each drum voice maps to a threat; toms and ride get their own kinds later
export type EncounterKind = 'chasm' | 'wall' | 'raindrop' | 'missile'

export type BossCallPhase = 'call' | 'response'

// In boss call-response sections, obstacles appear only once the boss plays their call beat
export function isBossObstacleRevealed({
  section,
  startBeat,
  noteBeat,
  rawBeat,
}: {
  section: SongSection
  startBeat: number
  noteBeat: number
  rawBeat: number
}): boolean {
  if (!section.boss || section.kind !== 'call-response') {
    return true
  }
  const phraseBeats = (section.measures * 4) / 2
  const callBeat = startBeat + (noteBeat - phraseBeats)
  return rawBeat >= callBeat - 0.08
}

// Determine whether a boss call-response section is currently in its call or response half
export function getBossCallResponsePhase({
  section,
  startBeat,
  rawBeat,
}: {
  section: SongSection
  startBeat: number
  rawBeat: number
}): { readonly phase: BossCallPhase; readonly barInPhase: number; readonly phaseBars: number } | null {
  if (!section.boss || section.kind !== 'call-response') {
    return null
  }
  const phaseBars = Math.max(1, section.measures / 2)
  const phraseBeats = phaseBars * 4
  const localBeat = Math.max(0, rawBeat - startBeat)
  if (localBeat < phraseBeats) {
    return {
      phase: 'call',
      barInPhase: Math.min(phaseBars, Math.floor(localBeat / 4) + 1),
      phaseBars,
    }
  }
  return {
    phase: 'response',
    barInPhase: Math.min(phaseBars, Math.floor((localBeat - phraseBeats) / 4) + 1),
    phaseBars,
  }
}

// Format a beat position inside a 4/4 measure for the scrolling ground ruler ("1", "+", "2", ...)
export function formatBeatRulerLabel(beatInMeasure: number): string {
  const normalized = ((beatInMeasure % 4) + 4) % 4
  const roundedEighth = Math.round(normalized * 2) / 2
  const whole = Math.floor(roundedEighth)
  const frac = roundedEighth - whole
  if (Math.abs(frac) < 0.01) {
    return String(whole + 1)
  }
  return '+'
}

// Format a compact beat-position tag for an obstacle ("1", "1+", "2", "2+", "3e", "3a", etc.)
export function formatObstacleBeatTag(beatInMeasure: number): string {
  const normalized = ((beatInMeasure % 4) + 4) % 4
  const quarterStep = Math.round(normalized * 4)
  const beatNum = Math.floor(quarterStep / 4) + 1
  const sub = quarterStep % 4
  if (sub === 0) {
    return String(beatNum)
  } else if (sub === 2) {
    return `${beatNum}+`
  } else if (sub === 1) {
    return `${beatNum}e`
  }
  return `${beatNum}a`
}

export const ENCOUNTER_BY_VOICE: Readonly<Partial<Record<DrumVoice, EncounterKind>>> = {
  kick: 'chasm',
  snare: 'wall',
  'hihat-closed': 'raindrop',
  'hihat-open': 'raindrop',
  crash: 'missile',
}

export function encounterForVoice(voice: DrumVoice): EncounterKind | null {
  return ENCOUNTER_BY_VOICE[voice] ?? null
}

// Screen-space frame the encounters move through, anchored on the hero's feet
export const BASE_PIXELS_PER_BEAT = 165
const MIN_PIXELS_PER_BEAT = 46

// Compute target camera zoom (pixelsPerBeat), runner anchor, and boss call lead distance
export function computeTraversalCamera({
  width,
  section,
}: {
  width: number
  section: SongSection
}): {
  readonly pixelsPerBeat: number
  readonly runnerX: number
  readonly bossLeadBeats: number
} {
  const isBossCallResponse = Boolean(section.boss && section.kind === 'call-response')
  const bossLeadBeats = isBossCallResponse ? Math.max(4, section.phraseMeasures * 4) : 4
  const runnerFrac = bossLeadBeats >= 16 ? 0.14 : bossLeadBeats >= 8 ? 0.18 : 0.24
  const runnerX = width * runnerFrac
  if (bossLeadBeats <= 4) {
    return { pixelsPerBeat: BASE_PIXELS_PER_BEAT, runnerX, bossLeadBeats }
  }
  // Zoom out so the full boss call phrase fits between the bunny and Claus's rig on the right
  const availableSpan = Math.max(240, width - runnerX - 115)
  const pixelsPerBeat = Math.max(
    MIN_PIXELS_PER_BEAT,
    Math.min(BASE_PIXELS_PER_BEAT, availableSpan / bossLeadBeats),
  )
  return { pixelsPerBeat, runnerX, bossLeadBeats }
}

export interface EncounterFrame {
  readonly heroX: number
  readonly groundY: number
  readonly ceilingY: number
  readonly pixelsPerBeat: number
  readonly chasmWidthBeats?: number
  // Screen-space origin of Claus's hi-hat cymbal so storm clouds always launch directly from it
  readonly cloudOrigin?: { readonly x: number; readonly y: number }
  // Beats before hit when storm clouds launch from Claus's hi-hat (4 for 1-bar, 8 for 2-bar, 16 for 4-bar)
  readonly cloudLaunchBeat?: number
}

// Hero body landmarks that each threat must touch exactly on its beat
export const HERO_CONTACT = {
  // Height of the hero's body center above the ground
  bodyHeight: 30,
  // Horizontal reach of a punch from the hero's center
  fistReach: 30,
  // Height of the open umbrella canopy above the ground
  umbrellaHeight: 88,
  // Radius of the crash shield bubble
  shieldRadius: 46,
} as const

// Default chasm width in beats; dynamically scaled from timing window + jump airtime during gameplay
export const CHASM_WIDTH_BEATS = 0.22

// Size the chasm so the earliest legal Good jump (-goodMs) lands right on the far lip:
// tighter timing windows leave less margin, making the pit visibly wider
export function computeChasmWidthBeats({
  timingPreset,
  bpm,
  jumpAirtimeBeats = 0.45,
}: {
  timingPreset: TimingPresetId
  bpm: number
  jumpAirtimeBeats?: number
}): number {
  const goodBeats = msToBeats(TIMING_WINDOW_PRESETS[timingPreset].goodMs, bpm)
  return Math.max(0.14, Math.min(0.42, jumpAirtimeBeats - goodBeats))
}
// Raindrops cling to the ceiling, then fall during the final beat before contact
export const RAINDROP_FALL_BEATS = 1
// Missiles launch from off-screen and home in over the final two beats
export const MISSILE_FLIGHT_BEATS = 2

export interface EncounterPose {
  readonly x: number
  readonly y: number
  // Heading in radians (missiles) or 0
  readonly angle: number
  // 0 before the threat starts its approach, 1 at contact
  readonly approach: number
  readonly visible: boolean
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

// Position a threat so it reaches its contact point when beatsUntil hits 0
export function encounterPose({
  kind,
  beatsUntil,
  frame,
}: {
  kind: EncounterKind
  beatsUntil: number
  frame: EncounterFrame
}): EncounterPose {
  const { heroX, groundY, ceilingY, pixelsPerBeat } = frame
  const scrollX = heroX + beatsUntil * pixelsPerBeat

  // Chasm: its leading edge scrolls with the ground and reaches the hero's feet on the beat
  if (kind === 'chasm') {
    return { x: scrollX, y: groundY, angle: 0, approach: clamp01(1 - beatsUntil / 4), visible: true }
  }

  // Wall: its face scrolls with the ground and reaches the hero's fist on the beat
  if (kind === 'wall') {
    return {
      x: scrollX + HERO_CONTACT.fistReach,
      y: groundY,
      angle: 0,
      approach: clamp01(1 - beatsUntil / 4),
      visible: true,
    }
  }

  // Raindrop: scrolls with the world, then falls with gravity easing onto the umbrella
  if (kind === 'raindrop') {
    const fall = clamp01(1 - beatsUntil / RAINDROP_FALL_BEATS)
    const contactY = groundY - HERO_CONTACT.umbrellaHeight
    const y =
      beatsUntil >= 0
        ? ceilingY + (contactY - ceilingY) * fall * fall
        : contactY + (-beatsUntil * pixelsPerBeat * 0.9)
    return { x: scrollX, y, angle: 0, approach: fall, visible: true }
  }

  return missilePose({ beatsUntil, frame })
}

// Missile: a homing curve from the upper right that lands on the shield edge on the beat
function missilePose({ beatsUntil, frame }: { beatsUntil: number; frame: EncounterFrame }): EncounterPose {
  const { heroX, groundY, ceilingY, pixelsPerBeat } = frame
  const t = clamp01(1 - beatsUntil / MISSILE_FLIGHT_BEATS)
  const contact = {
    x: heroX + HERO_CONTACT.shieldRadius,
    y: groundY - HERO_CONTACT.bodyHeight,
  }

  // After the beat a missed missile keeps flying into the hero
  if (beatsUntil < 0) {
    const overshoot = -beatsUntil * pixelsPerBeat
    return { x: contact.x - overshoot, y: contact.y, angle: Math.PI, approach: 1, visible: true }
  }

  // Quadratic Bezier: launch off-screen, swoop high, then dive in level with the hero
  const start = { x: heroX + (MISSILE_FLIGHT_BEATS + 1.5) * pixelsPerBeat, y: ceilingY + 10 }
  const ctrl = { x: heroX + pixelsPerBeat * 1.2, y: ceilingY - 30 }
  const u = 1 - t
  const x = u * u * start.x + 2 * u * t * ctrl.x + t * t * contact.x
  const y = u * u * start.y + 2 * u * t * ctrl.y + t * t * contact.y

  // Heading follows the curve's tangent so the nose points along its path
  const dx = 2 * u * (ctrl.x - start.x) + 2 * t * (contact.x - ctrl.x)
  const dy = 2 * u * (ctrl.y - start.y) + 2 * t * (contact.y - ctrl.y)
  return { x, y, angle: Math.atan2(dy, dx), approach: t, visible: beatsUntil <= MISSILE_FLIGHT_BEATS }
}
