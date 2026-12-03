import { describe, expect, it } from 'vitest'
import { LEVEL_1_KICK_SNARE_SONG } from '../../music-core'
import {
  BASE_PIXELS_PER_BEAT,
  CHASM_WIDTH_BEATS,
  HERO_CONTACT,
  computeChasmWidthBeats,
  computeTraversalCamera,
  encounterPose,
  formatBeatRulerLabel,
  formatObstacleBeatTag,
  getBossCallResponsePhase,
  isBossObstacleRevealed,
  type EncounterFrame,
  type EncounterKind,
} from './encounters'
import { HeroState, JUMP_AIRTIME_BEATS } from './heroState'

const frame: EncounterFrame = { heroX: 200, groundY: 400, ceilingY: 80, pixelsPerBeat: 165 }

describe('encounterPose', () => {
  // Contact point for each threat on its beat, relative to the hero
  const contact: Record<EncounterKind, { x: number; y: number }> = {
    chasm: { x: frame.heroX, y: frame.groundY },
    wall: { x: frame.heroX + HERO_CONTACT.fistReach, y: frame.groundY },
    raindrop: { x: frame.heroX, y: frame.groundY - HERO_CONTACT.umbrellaHeight },
    missile: {
      x: frame.heroX + HERO_CONTACT.shieldRadius,
      y: frame.groundY - HERO_CONTACT.bodyHeight,
    },
  }

  it.each(Object.keys(contact) as EncounterKind[])('puts a %s on its contact point exactly on the beat', (kind) => {
    const pose = encounterPose({ kind, beatsUntil: 0, frame })
    expect(pose.x).toBeCloseTo(contact[kind].x)
    expect(pose.y).toBeCloseTo(contact[kind].y)
    expect(pose.visible).toBe(true)
  })

  it('approaches from ahead: ground threats from the right, raindrops from above', () => {
    for (const kind of ['chasm', 'wall', 'missile'] as const) {
      expect(encounterPose({ kind, beatsUntil: 0.5, frame }).x).toBeGreaterThan(contact[kind].x)
    }
    const drop = encounterPose({ kind: 'raindrop', beatsUntil: 0.5, frame })
    expect(drop.y).toBeLessThan(contact.raindrop.y)
    expect(encounterPose({ kind: 'raindrop', beatsUntil: 3, frame }).y).toBeCloseTo(frame.ceilingY)
  })

  it('keeps missiles off-screen until their flight begins', () => {
    expect(encounterPose({ kind: 'missile', beatsUntil: 3, frame }).visible).toBe(false)
  })
})

describe('HeroState', () => {
  it('plays the drum action on input and a matching mishap only on a miss', () => {
    const hero = new HeroState()
    hero.onInput({ voice: 'kick', bpm: 80 })
    expect(hero.actionProgress('jump')).toBe(0)

    hero.onJudged({ voice: 'snare', hit: true })
    expect(hero.reaction).toBeNull()
    hero.onJudged({ voice: 'hihat-closed', hit: false })
    expect(hero.reaction?.kind).toBe('soaked')
  })

  it('clears a chasm yet lands before kicks a half beat apart', () => {
    expect(JUMP_AIRTIME_BEATS).toBeGreaterThan(CHASM_WIDTH_BEATS)
    expect(JUMP_AIRTIME_BEATS).toBeLessThan(0.5)
    const hero = new HeroState()
    hero.onInput({ voice: 'kick', bpm: 120 })
    hero.step(0.25)
    expect(hero.actionProgress('jump')).toBeNull()
  })
})

describe('boss obstacle reveal and phase timing', () => {
  it('keeps boss obstacles hidden until the boss plays their call beat and reports call/response phase', () => {
    const twoBarBoss = LEVEL_1_KICK_SNARE_SONG.sections.find((s) => s.id === 'boots-2a')!
    // 2-bar call + 2-bar response = 4 measures (16 beats); response beat 10 maps to call beat 2
    expect(
      isBossObstacleRevealed({
        section: twoBarBoss,
        startBeat: 100,
        noteBeat: 10,
        rawBeat: 101.5,
      }),
    ).toBe(false)
    expect(
      isBossObstacleRevealed({
        section: twoBarBoss,
        startBeat: 100,
        noteBeat: 10,
        rawBeat: 102,
      }),
    ).toBe(true)

    expect(
      getBossCallResponsePhase({ section: twoBarBoss, startBeat: 100, rawBeat: 105 }),
    ).toEqual({ phase: 'call', barInPhase: 2, phaseBars: 2 })
    expect(
      getBossCallResponsePhase({ section: twoBarBoss, startBeat: 100, rawBeat: 108.5 }),
    ).toEqual({ phase: 'response', barInPhase: 1, phaseBars: 2 })
  })

  it('formats 4/4 beat ruler labels and obstacle beat tags for downbeats and offbeats', () => {
    expect([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(formatBeatRulerLabel)).toEqual([
      '1',
      '+',
      '2',
      '+',
      '3',
      '+',
      '4',
      '+',
    ])
    expect([0, 0.5, 1, 2.5, 3.25, 3.75].map(formatObstacleBeatTag)).toEqual([
      '1',
      '1+',
      '2',
      '3+',
      '4e',
      '4a',
    ])
  })

  it('scales chasm width with the timing window preset so tighter windows show wider pits', () => {
    const generous = computeChasmWidthBeats({ timingPreset: 'generous', bpm: 85 })
    const standard = computeChasmWidthBeats({ timingPreset: 'standard', bpm: 85 })
    const tight = computeChasmWidthBeats({ timingPreset: 'tight', bpm: 85 })

    expect(generous).toBeLessThan(standard)
    expect(standard).toBeLessThan(tight)
    expect(tight).toBeLessThan(JUMP_AIRTIME_BEATS)
  })

  it('distinguishes open-hat canopy from closed-hat umbrella and clears missing-stick alert on closed hat', () => {
    const hero = new HeroState()
    hero.onInput({ voice: 'hihat-open', bpm: 90 })
    expect(hero.actionProgress('umbrella-open')).toBe(0)
    expect(hero.actionProgress('umbrella')).toBeNull()

    hero.triggerMissingStickAlert()
    expect(hero.missingStickAlertProgress()).toBe(0)

    hero.onInput({ voice: 'hihat-closed', bpm: 90 })
    expect(hero.actionProgress('umbrella')).toBe(0)
    expect(hero.missingStickAlertProgress()).toBeNull()
  })

  it('zooms out camera and backs the boss up to 2 bars / 4 bars for longer boss phrases', () => {
    const oneBar = LEVEL_1_KICK_SNARE_SONG.sections.find((s) => s.id === 'boots-1c')!
    const twoBar = LEVEL_1_KICK_SNARE_SONG.sections.find((s) => s.id === 'boots-2a')!
    const fourBar = LEVEL_1_KICK_SNARE_SONG.sections.find((s) => s.id === 'boots-4a')!

    const cam1 = computeTraversalCamera({ width: 1280, section: oneBar })
    const cam2 = computeTraversalCamera({ width: 1280, section: twoBar })
    const cam4 = computeTraversalCamera({ width: 1280, section: fourBar })

    expect(cam1.bossLeadBeats).toBe(4)
    expect(cam1.pixelsPerBeat).toBe(BASE_PIXELS_PER_BEAT)
    expect(cam2.bossLeadBeats).toBe(8)
    expect(cam2.pixelsPerBeat).toBeLessThan(cam1.pixelsPerBeat)
    expect(cam2.runnerX + cam2.bossLeadBeats * cam2.pixelsPerBeat).toBeLessThanOrEqual(1280 - 110)
    expect(cam4.bossLeadBeats).toBe(16)
    expect(cam4.pixelsPerBeat).toBeLessThan(cam2.pixelsPerBeat)
  })
})
