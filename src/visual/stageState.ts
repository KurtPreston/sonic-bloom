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

export interface PianoNoteVisual {
  readonly id: number
  readonly midiNote: number
  readonly x: number
  readonly y: number
  readonly color: string
  readonly velocity: number
  ageSec: number
  keyHeld: boolean
  releasedAgeSec: number | null
}

const MAX_EFFECTS = 120
const MAX_PARTICLES = 320
const MAX_PIANO_NOTES = 64
const PIANO_RELEASE_SEC = 0.65

// Map MIDI pitch (C2=36 .. C6=84) to a normalized stage coordinate and luminous color
function pianoVisualMetrics(midiNote: number): {
  x: number
  y: number
  color: string
} {
  const clamped = Math.max(24, Math.min(96, midiNote))
  const norm = (clamped - 24) / (96 - 24)
  const x = 0.08 + norm * 0.84
  const y = 0.72 - norm * 0.46
  // Sweep hue from deep azure in the bass through teal/emerald to warm gold-rose in treble
  const hue = Math.round(215 - norm * 165 + 360) % 360
  const color = `hsl(${hue}, 88%, 68%)`
  return { x, y, color }
}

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

// Headless simulation state for the dormant-to-awakened drum and piano stage
export class VisualStageState {
  effects: VisualEffect[] = []
  particles: VisualParticle[] = []
  pianoNotes: PianoNoteVisual[] = []
  sustainDown = false
  bloomEnergy = 0
  groundPulse = 0
  private nextId = 1

  // Ingest a normalized performance event and spawn drum or piano visual geometry
  handleEvent(event: PerformanceEvent): void {
    if (event.instrument === 'piano') {
      this.handlePianoEvent(event)
      return
    }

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

  private handlePianoEvent(event: PerformanceEvent): void {
    if (event.kind === 'sustain') {
      const pressed = Boolean(event.sustainPressed)
      this.sustainDown = pressed
      if (!pressed) {
        for (const note of this.pianoNotes) {
          if (!note.keyHeld && note.releasedAgeSec === null) {
            note.releasedAgeSec = 0
          }
        }
      }
      return
    }

    const midiNote = event.midiNote
    if (midiNote === undefined) {
      return
    }

    if (event.kind === 'note-off') {
      for (const note of this.pianoNotes) {
        if (note.midiNote === midiNote && note.keyHeld) {
          note.keyHeld = false
          if (!this.sustainDown && note.releasedAgeSec === null) {
            note.releasedAgeSec = 0
          }
        }
      }
      return
    }

    const velocity = Math.max(0.12, normalizeVelocity(event.velocity))
    const metrics = pianoVisualMetrics(midiNote)

    // Release any lingering visual for the same pitch before creating the fresh strike
    for (const existing of this.pianoNotes) {
      if (existing.midiNote === midiNote && existing.releasedAgeSec === null) {
        existing.keyHeld = false
        existing.releasedAgeSec = 0
      }
    }

    this.bloomEnergy = Math.min(1, this.bloomEnergy + 0.08 + velocity * 0.14)
    this.pianoNotes.push({
      id: this.nextId,
      midiNote,
      x: metrics.x,
      y: metrics.y,
      color: metrics.color,
      velocity,
      ageSec: 0,
      keyHeld: true,
      releasedAgeSec: null,
    })
    this.nextId += 1

    if (this.pianoNotes.length > MAX_PIANO_NOTES) {
      this.pianoNotes.splice(0, this.pianoNotes.length - MAX_PIANO_NOTES)
    }

    // Spawn rising harmonic motes on key strike
    const count = Math.round(4 + velocity * 6)
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: metrics.x + (Math.random() - 0.5) * 0.02,
        y: metrics.y,
        vx: (Math.random() - 0.5) * 0.04,
        vy: -(0.06 + Math.random() * 0.16) * (0.6 + velocity * 0.7),
        size: 1.6 + velocity * 2.4,
        color: metrics.color,
        ageSec: 0,
        durationSec: 0.45 + Math.random() * 0.45,
      })
    }

    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES)
    }
  }

  // Advance simulation time and prune expired effects, piano ribbons, and particles
  step(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))

    // Held piano notes keep the world gently awakened while sustaining
    const hasSustainedPiano = this.pianoNotes.some(
      (note) => note.releasedAgeSec === null,
    )
    const decayRate = hasSustainedPiano ? 0.06 : 0.24
    this.bloomEnergy = Math.max(
      hasSustainedPiano ? 0.25 : 0,
      this.bloomEnergy - dt * decayRate,
    )
    this.groundPulse = Math.max(0, this.groundPulse - dt * 3.4)

    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      const effect = this.effects[i]
      const rate = effect.choked ? 5.5 : 1
      effect.ageSec += dt * rate
      if (effect.ageSec >= effect.durationSec) {
        this.effects.splice(i, 1)
      }
    }

    for (let i = this.pianoNotes.length - 1; i >= 0; i -= 1) {
      const note = this.pianoNotes[i]
      note.ageSec += dt
      if (note.releasedAgeSec !== null) {
        note.releasedAgeSec += dt
        if (note.releasedAgeSec >= PIANO_RELEASE_SEC) {
          this.pianoNotes.splice(i, 1)
        }
      } else if (note.ageSec > 6) {
        // Gentle safety fade for very long held notes
        note.releasedAgeSec = 0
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
