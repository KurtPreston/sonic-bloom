import { normalizeVelocity, type PerformanceEvent } from '../music-core'
import { evaluateEnvelope } from './modulation'
import type { AvSynthPatch } from './patch'

export interface AvSynthNoteVisual {
  readonly id: number
  readonly midiNote: number
  readonly normPitch: number
  readonly x: number
  readonly y: number
  readonly velocity: number
  ageSec: number
  keyHeld: boolean
  releasedAgeSec: number | null
  releaseStartLevel: number
}

export interface AvSynthTrailMote {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  hue: number
  ageSec: number
  durationSec: number
}

const MAX_ACTIVE_NOTES = 48
const MAX_TRAIL_MOTES = 260

// Map MIDI pitch (C2=36 .. C6=84) to normalized stage coordinates
export function pitchToStageCoords(midiNote: number): {
  readonly normPitch: number
  readonly x: number
  readonly y: number
} {
  const clamped = Math.max(24, Math.min(96, midiNote))
  const normPitch = (clamped - 24) / (96 - 24)
  return {
    normPitch,
    x: 0.08 + normPitch * 0.84,
    y: 0.72 - normPitch * 0.44,
  }
}

// Headless simulation state for an audio/visual synth layer
export class AvSynthVisualState {
  notes: AvSynthNoteVisual[] = []
  motes: AvSynthTrailMote[] = []
  sustainDown = false
  energy = 0
  private nextId = 1

  // Ingest live or scheduled note-on, note-off, and sustain events
  handleEvent({
    event,
    patch,
  }: {
    readonly event: PerformanceEvent
    readonly patch: AvSynthPatch
  }): void {
    if (event.kind === 'sustain') {
      const pressed = Boolean(event.sustainPressed)
      this.sustainDown = pressed
      if (!pressed) {
        for (const note of this.notes) {
          if (!note.keyHeld && note.releasedAgeSec === null) {
            this.beginRelease(note, patch)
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
      this.noteOff({ midiNote, patch })
      return
    }
    this.noteOn({ midiNote, velocity: event.velocity, patch })
  }

  // Release the held visual for a pitch (respecting sustain)
  noteOff({ midiNote, patch }: { readonly midiNote: number; readonly patch: AvSynthPatch }): void {
    for (const note of this.notes) {
      if (note.midiNote === midiNote && note.keyHeld) {
        note.keyHeld = false
        if (!this.sustainDown && note.releasedAgeSec === null) {
          this.beginRelease(note, patch)
        }
      }
    }
  }

  // Spawn a struck note visual with burst motes
  noteOn({
    midiNote,
    velocity: rawVelocity,
    patch,
  }: {
    readonly midiNote: number
    readonly velocity: number
    readonly patch: AvSynthPatch
  }): void {
    const velocity = Math.max(0.12, normalizeVelocity(rawVelocity))
    const coords = pitchToStageCoords(midiNote)

    // Release any lingering visual for the same pitch before spawning the new strike
    for (const existing of this.notes) {
      if (existing.midiNote === midiNote && existing.releasedAgeSec === null) {
        existing.keyHeld = false
        this.beginRelease(existing, patch)
      }
    }

    this.energy = Math.min(1, this.energy + 0.14 + velocity * 0.2)
    this.notes.push({
      id: this.nextId,
      midiNote,
      normPitch: coords.normPitch,
      x: coords.x,
      y: coords.y,
      velocity,
      ageSec: 0,
      keyHeld: true,
      releasedAgeSec: null,
      releaseStartLevel: patch.env.sustain,
    })
    this.nextId += 1

    if (this.notes.length > MAX_ACTIVE_NOTES) {
      this.notes.splice(0, this.notes.length - MAX_ACTIVE_NOTES)
    }

    // Spawn burst motes proportional to velocity and configured trail length
    const count = Math.round((3 + velocity * 6) * (0.4 + patch.visual.trailLength * 0.9))
    const hue = (patch.visual.hueBase + coords.normPitch * patch.visual.hueSpread) % 360
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.4
      const speed = (0.04 + Math.random() * 0.12) * (0.5 + velocity * 0.7)
      this.motes.push({
        x: coords.x,
        y: coords.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.03,
        size: 1.8 + velocity * 2.6 * patch.visual.scale,
        hue,
        ageSec: 0,
        durationSec: 0.35 + patch.visual.trailLength * 0.8 + Math.random() * 0.3,
      })
    }

    if (this.motes.length > MAX_TRAIL_MOTES) {
      this.motes.splice(0, this.motes.length - MAX_TRAIL_MOTES)
    }
  }

  // Advance note envelopes, emit gentle sustain trails, and prune finished visuals
  step({ dtSec, patch }: { readonly dtSec: number; readonly patch: AvSynthPatch }): void {
    const dt = Math.max(0, Math.min(0.1, dtSec))
    const hasHeld = this.notes.some((note) => note.releasedAgeSec === null)
    const decayRate = hasHeld ? 0.08 : 0.32
    this.energy = Math.max(hasHeld ? 0.28 : 0, this.energy - dt * decayRate)

    for (let i = this.notes.length - 1; i >= 0; i -= 1) {
      const note = this.notes[i]
      note.ageSec += dt
      if (note.releasedAgeSec !== null) {
        note.releasedAgeSec += dt
      } else if (note.ageSec > 10) {
        // Safety release for orphaned held notes
        this.beginRelease(note, patch)
      }

      const sample = evaluateEnvelope({
        env: patch.env,
        ageSec: note.ageSec,
        releasedAgeSec: note.releasedAgeSec,
        releaseStartLevel: note.releaseStartLevel,
      })
      if (sample.stage === 'finished') {
        this.notes.splice(i, 1)
      }
    }

    for (let i = this.motes.length - 1; i >= 0; i -= 1) {
      const mote = this.motes[i]
      mote.ageSec += dt
      if (mote.ageSec >= mote.durationSec) {
        this.motes.splice(i, 1)
        continue
      }
      mote.x += mote.vx * dt
      mote.y += mote.vy * dt
      mote.vx *= 0.96
      mote.vy *= 0.96
    }
  }

  // Release all held note visuals cleanly (e.g. on blur or patch reset)
  releaseAll(patch: AvSynthPatch): void {
    this.sustainDown = false
    for (const note of this.notes) {
      note.keyHeld = false
      if (note.releasedAgeSec === null) {
        this.beginRelease(note, patch)
      }
    }
  }

  private beginRelease(note: AvSynthNoteVisual, patch: AvSynthPatch): void {
    const current = evaluateEnvelope({
      env: patch.env,
      ageSec: note.ageSec,
      releasedAgeSec: null,
    })
    note.releaseStartLevel = Math.max(0.05, current.level)
    note.releasedAgeSec = 0
  }
}
