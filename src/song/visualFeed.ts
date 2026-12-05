import { AvSynthVisualState, DEFAULT_AV_SYNTH_PRESETS, type AvSynthPatch } from '../synth'
import type { SongInstrument } from './types'

// One synth instrument's visual layer and the patch its latest note used
export interface SongVisualLayer {
  readonly instrumentId: string
  readonly state: AvSynthVisualState
  patch: AvSynthPatch
}

interface TimedVisualEvent {
  readonly atSec: number
  readonly kind: 'on' | 'off'
  readonly instrumentId: string
  readonly midiNote: number
  readonly velocity: number
  readonly patch: AvSynthPatch
}

export interface EnqueueVisualNoteParams {
  readonly instrumentId: string
  readonly midiNote: number
  readonly velocity: number
  readonly startTimeSec: number
  readonly durationSec: number
  readonly patch: AvSynthPatch
}

// Turns lookahead-scheduled song notes into time-accurate per-instrument synth visuals
export class SongVisualFeed {
  private layers: SongVisualLayer[] = []
  private queue: TimedVisualEvent[] = []

  getLayers(): readonly SongVisualLayer[] {
    return this.layers
  }

  getPendingCount(): number {
    return this.queue.length
  }

  // Keep one layer per synth instrument, in instrument order
  setInstruments(instruments: readonly SongInstrument[]): void {
    const existing = new Map(this.layers.map((layer) => [layer.instrumentId, layer]))
    this.layers = instruments
      .filter((inst) => inst.kind === 'synth')
      .map((inst) => {
        const basePatch = inst.patch ?? DEFAULT_AV_SYNTH_PRESETS[0]
        const layer = existing.get(inst.id)
        if (layer) {
          layer.patch = basePatch
          return layer
        }
        return { instrumentId: inst.id, state: new AvSynthVisualState(), patch: basePatch }
      })
    const ids = new Set(this.layers.map((layer) => layer.instrumentId))
    this.queue = this.queue.filter((event) => ids.has(event.instrumentId))
  }

  // Queue a note's visual strike and release at its scheduled audio times
  enqueueNote({
    instrumentId,
    midiNote,
    velocity,
    startTimeSec,
    durationSec,
    patch,
  }: EnqueueVisualNoteParams): void {
    const base = { instrumentId, midiNote, velocity, patch }
    this.insert({ ...base, kind: 'on', atSec: startTimeSec })
    this.insert({ ...base, kind: 'off', atSec: startTimeSec + Math.max(0.02, durationSec) })
  }

  // Fire due events into their layers, then advance every layer's envelopes and motes
  step({ audioNowSec, dtSec }: { readonly audioNowSec: number; readonly dtSec: number }): void {
    let fired = 0
    while (fired < this.queue.length && this.queue[fired].atSec <= audioNowSec) {
      this.apply(this.queue[fired])
      fired += 1
    }
    if (fired > 0) {
      this.queue.splice(0, fired)
    }
    for (const layer of this.layers) {
      layer.state.step({ dtSec, patch: layer.patch })
    }
  }

  // Drop pending events and release every held visual (stop, seek, or loop restart)
  clear(): void {
    this.queue = []
    for (const layer of this.layers) {
      layer.state.releaseAll(layer.patch)
    }
  }

  // Sorted insert by time; note-offs sort before note-ons at the same instant
  private insert(event: TimedVisualEvent): void {
    let i = this.queue.length
    while (i > 0) {
      const prev = this.queue[i - 1]
      if (prev.atSec < event.atSec || (prev.atSec === event.atSec && !(prev.kind === 'on' && event.kind === 'off'))) {
        break
      }
      i -= 1
    }
    this.queue.splice(i, 0, event)
  }

  private apply(event: TimedVisualEvent): void {
    const layer = this.layers.find((item) => item.instrumentId === event.instrumentId)
    if (!layer) {
      return
    }
    if (event.kind === 'on') {
      layer.patch = event.patch
      layer.state.noteOn({ midiNote: event.midiNote, velocity: event.velocity, patch: event.patch })
    } else {
      layer.state.noteOff({ midiNote: event.midiNote, patch: layer.patch })
    }
  }
}
