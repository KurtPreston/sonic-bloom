import type { DrumVoice } from '../../music-core'
import { encounterForVoice, type EncounterKind } from './encounters'

export type HeroActionKind = 'jump' | 'punch' | 'umbrella' | 'umbrella-open' | 'shield'
export type HeroMissKind = 'fall' | 'bonk' | 'soaked' | 'knockback'

interface Timed<K> {
  readonly kind: K
  ageSec: number
  readonly durationSec: number
}

// The action each threat demands, and the mishap when it's missed
const ACTION_FOR: Record<EncounterKind, HeroActionKind> = {
  chasm: 'jump',
  wall: 'punch',
  raindrop: 'umbrella',
  missile: 'shield',
}
const MISS_FOR: Record<EncounterKind, HeroMissKind> = {
  chasm: 'fall',
  wall: 'bonk',
  raindrop: 'soaked',
  missile: 'knockback',
}
const MISS_DURATION_SEC: Record<HeroMissKind, number> = {
  fall: 0.6,
  bonk: 0.7,
  soaked: 1.0,
  knockback: 0.6,
}

// Jump airtime in beats: long enough to clear a chasm, short enough for kicks a half beat apart
export const JUMP_AIRTIME_BEATS = 0.45

// Action length in seconds; the jump scales with tempo so it always lands before the next 8th
function actionDurationSec({ kind, bpm }: { kind: HeroActionKind; bpm: number }): number {
  if (kind === 'jump') {
    return (JUMP_AIRTIME_BEATS * 60) / bpm
  }
  return { punch: 0.25, umbrella: 0.35, 'umbrella-open': 0.42, shield: 0.6 }[kind]
}

const MISSING_STICK_ALERT_SEC = 0.9

// Hero animation state: immediate actions from raw input, mishaps from judged misses
export class HeroState {
  private actions = new Map<HeroActionKind, Timed<HeroActionKind>>()
  reaction: Timed<HeroMissKind> | null = null
  // Live hi-hat pedal state (MIDI CC#4 held down) — renders the umbrella stick ready
  hiHatPedalDown = false
  // Flashes red in the missing-stick space when open hat is played for a closed-hat raindrop
  private missingStickAlert: { ageSec: number; readonly durationSec: number } | null = null
  // Seconds of elapsed animation time, for run-cycle and blink timing
  clockSec = 0

  setHiHatPedalDown(down: boolean): void {
    this.hiHatPedalDown = down
  }

  triggerMissingStickAlert(): void {
    this.missingStickAlert = { ageSec: 0, durationSec: MISSING_STICK_ALERT_SEC }
  }

  missingStickAlertProgress(): number | null {
    if (!this.missingStickAlert) {
      return null
    }
    return Math.min(1, this.missingStickAlert.ageSec / this.missingStickAlert.durationSec)
  }

  // Expression: perform the drum's action the moment it is played, regardless of timing
  onInput({ voice, bpm }: { voice: DrumVoice; bpm: number }): void {
    if (voice === 'hihat-open') {
      this.actions.set('umbrella-open', {
        kind: 'umbrella-open',
        ageSec: 0,
        durationSec: actionDurationSec({ kind: 'umbrella-open', bpm }),
      })
      return
    }
    const encounter = encounterForVoice(voice)
    if (!encounter) {
      return
    }
    const kind = ACTION_FOR[encounter]
    if (kind === 'umbrella') {
      this.missingStickAlert = null
    }
    this.actions.set(kind, { kind, ageSec: 0, durationSec: actionDurationSec({ kind, bpm }) })
  }

  // Judgment: a missed note plays the matching mishap; hits need no extra reaction
  onJudged({ voice, hit }: { voice: DrumVoice; hit: boolean }): void {
    const encounter = encounterForVoice(voice)
    if (hit || !encounter) {
      return
    }
    const kind = MISS_FOR[encounter]
    this.reaction = { kind, ageSec: 0, durationSec: MISS_DURATION_SEC[kind] }
  }

  // Progress 0..1 of an active action, or null when idle
  actionProgress(kind: HeroActionKind): number | null {
    const action = this.actions.get(kind)
    return action ? Math.min(1, action.ageSec / action.durationSec) : null
  }

  // Progress 0..1 of the current mishap, or null when none is playing
  reactionProgress(kind: HeroMissKind): number | null {
    const r = this.reaction
    return r && r.kind === kind ? Math.min(1, r.ageSec / r.durationSec) : null
  }

  // Advance timers and expire finished actions and mishaps
  step(dt: number): void {
    this.clockSec += dt
    for (const [kind, action] of this.actions) {
      action.ageSec += dt
      if (action.ageSec >= action.durationSec) {
        this.actions.delete(kind)
      }
    }
    if (this.reaction) {
      this.reaction.ageSec += dt
      if (this.reaction.ageSec >= this.reaction.durationSec) {
        this.reaction = null
      }
    }
    if (this.missingStickAlert) {
      this.missingStickAlert.ageSec += dt
      if (this.missingStickAlert.ageSec >= this.missingStickAlert.durationSec) {
        this.missingStickAlert = null
      }
    }
  }

  reset(): void {
    this.actions.clear()
    this.reaction = null
    this.missingStickAlert = null
  }
}
