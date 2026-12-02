import type { DrumVoice } from '../../music-core'

// Immediate hero expression timers driven by raw drum input (independent of judgment)
export class HeroState {
  jumpAgeSec: number | null = null
  shieldGlow = 0
  slashAgeSec: number | null = null

  // Trigger the physical action for a drum voice the moment it is played
  onInput(voice: DrumVoice): void {
    if (voice === 'kick') {
      this.jumpAgeSec = 0
    } else if (voice === 'snare') {
      this.slashAgeSec = 0
    } else if (voice === 'hihat-closed' || voice === 'hihat-open') {
      this.shieldGlow = Math.min(1, this.shieldGlow + 0.45)
    }
  }

  // Advance animation timers and expire finished actions
  step(dt: number): void {
    if (this.jumpAgeSec !== null) {
      this.jumpAgeSec += dt
      if (this.jumpAgeSec > 0.52) {
        this.jumpAgeSec = null
      }
    }
    if (this.slashAgeSec !== null) {
      this.slashAgeSec += dt
      if (this.slashAgeSec > 0.28) {
        this.slashAgeSec = null
      }
    }
    this.shieldGlow = Math.max(0, this.shieldGlow - dt * 1.4)
  }

  reset(): void {
    this.jumpAgeSec = null
    this.slashAgeSec = null
    this.shieldGlow = 0
  }
}
