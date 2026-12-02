import { describe, expect, it } from 'vitest'
import {
  CHASM_WIDTH_BEATS,
  HERO_CONTACT,
  encounterPose,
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
