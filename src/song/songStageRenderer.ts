import {
  DEFAULT_AV_SYNTH_PRESETS,
  renderAvSynthBackdrop,
  renderAvSynthLayer,
} from '../synth'
import type { SongVisualLayer } from './visualFeed'

export interface RenderSongSynthStageParams {
  readonly ctx: CanvasRenderingContext2D
  readonly width: number
  readonly height: number
  readonly layers: readonly SongVisualLayer[]
  readonly timeSec: number
  readonly bpm: number
}

// Composite every synth instrument's visual layer over one shared backdrop
export function renderSongSynthStage({
  ctx,
  width,
  height,
  layers,
  timeSec,
  bpm,
}: RenderSongSynthStageParams): void {
  // Tint the backdrop from the most energetic layer so the sky follows the lead voice
  const lead = layers.reduce<SongVisualLayer | null>(
    (best, layer) => (!best || layer.state.energy > best.state.energy ? layer : best),
    null,
  )
  const energy = layers.reduce((sum, layer) => sum + layer.state.energy, 0)
  renderAvSynthBackdrop({
    ctx,
    width,
    height,
    energy: Math.min(1, energy),
    patch: lead?.patch ?? DEFAULT_AV_SYNTH_PRESETS[0],
    timeSec,
    bpm,
  })

  // Draw each instrument's notes with its own patch and render mode
  for (const layer of layers) {
    renderAvSynthLayer({ ctx, width, height, state: layer.state, patch: layer.patch, timeSec, bpm })
  }
}
