import {
  DRUM_VOICE_BY_ID,
  normalizeVelocity,
  type DrumVoice,
  type PerformanceEvent,
} from '../music-core'

export interface NormalizedPoint {
  readonly x: number
  readonly y: number
}

// Spatial origin for each drum voice on a normalized [0..1] stage, echoing a real kit layout
export const VOICE_ORIGINS: Readonly<Record<DrumVoice, NormalizedPoint>> = {
  crash: { x: 0.24, y: 0.24 },
  ride: { x: 0.76, y: 0.24 },
  'hihat-open': { x: 0.16, y: 0.44 },
  'hihat-closed': { x: 0.19, y: 0.54 },
  'tom-high': { x: 0.4, y: 0.34 },
  'tom-mid': { x: 0.58, y: 0.34 },
  'tom-low': { x: 0.78, y: 0.56 },
  snare: { x: 0.36, y: 0.58 },
  kick: { x: 0.5, y: 0.76 },
}

export type EffectKind =
  | 'shockwave'
  | 'fracture'
  | 'shimmer'
  | 'open-halo'
  | 'tom-arc'
  | 'sunburst'
  | 'bell-ripple'

export interface VisualEffect {
  readonly id: number
  readonly voice: DrumVoice
  readonly kind: EffectKind
  readonly x: number
  readonly y: number
  readonly color: string
  readonly velocity: number
  readonly durationSec: number
  ageSec: number
  choked: boolean
}

export interface VisualParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  ageSec: number
  durationSec: number
}

const MAX_EFFECTS = 120
const MAX_PARTICLES = 320

function effectKindForVoice(voice: DrumVoice): EffectKind {
  switch (voice) {
    case 'kick':
      return 'shockwave'
    case 'snare':
      return 'fracture'
    case 'hihat-closed':
      return 'shimmer'
    case 'hihat-open':
      return 'open-halo'
    case 'tom-high':
    case 'tom-mid':
    case 'tom-low':
      return 'tom-arc'
    case 'crash':
      return 'sunburst'
    case 'ride':
      return 'bell-ripple'
  }
}

function durationForVoice(voice: DrumVoice, velocity: number): number {
  const boost = 0.8 + velocity * 0.45
  switch (voice) {
    case 'kick':
      return 0.58 * boost
    case 'snare':
      return 0.38 * boost
    case 'hihat-closed':
      return 0.24 * boost
    case 'hihat-open':
      return 0.72 * boost
    case 'tom-high':
    case 'tom-mid':
    case 'tom-low':
      return 0.5 * boost
    case 'crash':
      return 1.25 * boost
    case 'ride':
      return 0.85 * boost
  }
}

// Headless simulation state for the dormant-to-awakened drum stage
export class VisualStageState {
  effects: VisualEffect[] = []
  particles: VisualParticle[] = []
  bloomEnergy = 0
  groundPulse = 0
  private nextId = 1

  // Ingest a normalized performance event and spawn voice-specific visual geometry
  handleEvent(event: PerformanceEvent): void {
    if (event.kind !== 'note-on' || !event.voice) {
      return
    }

    const voice = event.voice
    const velocity = Math.max(0.12, normalizeVelocity(event.velocity))
    const origin = VOICE_ORIGINS[voice]
    const color = DRUM_VOICE_BY_ID[voice].color

    // Closed hi-hat visually chokes ringing open hi-hat halos, mirroring the audio choke
    if (voice === 'hihat-closed') {
      for (const effect of this.effects) {
        if (effect.voice === 'hihat-open') {
          effect.choked = true
        }
      }
    }

    // Awaken the dormant world proportionally to hit energy
    this.bloomEnergy = Math.min(1, this.bloomEnergy + 0.14 + velocity * 0.22)
    if (voice === 'kick') {
      this.groundPulse = Math.min(1, this.groundPulse + 0.4 + velocity * 0.6)
    }

    this.effects.push({
      id: this.nextId,
      voice,
      kind: effectKindForVoice(voice),
      x: origin.x,
      y: origin.y,
      color,
      velocity,
      durationSec: durationForVoice(voice, velocity),
      ageSec: 0,
      choked: false,
    })
    this.nextId += 1

    if (this.effects.length > MAX_EFFECTS) {
      this.effects.splice(0, this.effects.length - MAX_EFFECTS)
    }

    this.spawnParticles({ origin, color, velocity, voice })
  }

  // Advance simulation time and prune expired effects and particles
  step(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))

    // Gently return toward dormant state during silence
    this.bloomEnergy = Math.max(0, this.bloomEnergy - dt * 0.24)
    this.groundPulse = Math.max(0, this.groundPulse - dt * 3.4)

    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i]
      const rate = effect.choked ? 5.5 : 1
      effect.ageSec += dt * rate
      if (effect.ageSec >= effect.durationSec) {
        this.effects.splice(i, 1)
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i]
      particle.ageSec += dt
      if (particle.ageSec >= particle.durationSec) {
        this.particles.splice(i, 1)
        continue
      }
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt
      particle.vx *= 0.96
      particle.vy *= 0.96
    }
  }

  private spawnParticles({
    origin,
    color,
    velocity,
    voice,
  }: {
    origin: NormalizedPoint
    color: string
    velocity: number
    voice: DrumVoice
  }): void {
    const baseCount =
      voice === 'crash'
        ? 18
        : voice === 'snare'
          ? 12
          : voice === 'hihat-open'
            ? 10
            : 6
    const count = Math.round(baseCount * (0.45 + velocity * 0.75))

    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35
      const speed = (0.08 + Math.random() * 0.26) * (0.6 + velocity * 0.8)
      this.particles.push({
        x: origin.x,
        y: origin.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + velocity * 3.2 * (0.5 + Math.random() * 0.6),
        color,
        ageSec: 0,
        durationSec: 0.32 + Math.random() * 0.45,
      })
    }

    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES)
    }
  }
}
