import type { RefObject } from 'react'
import {
  renderBossArena,
  renderSpatialKitCues,
  renderTraversalWorld,
  type GameSessionSnapshot,
} from '../game'
import { renderAvSynthStage } from '../synth'
import { renderSongSynthStage } from '../song'
import { stepAndRenderStudioPreview } from './studioPreviewFrame'
import { renderStage } from '../visual'
import type { JamRuntime } from './jamRuntime'

// Shared per-frame state and outputs the animation loop needs from JamSandbox
export interface FrameContext {
  readonly runtime: JamRuntime
  readonly canvasRef: RefObject<HTMLCanvasElement | null>
  readonly kitCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly previewCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly setStudioPlayheadMeasure: (measure: number | null) => void
  readonly setGameSnapshot: (snapshot: GameSessionSnapshot) => void
  readonly scopeBuffer: Float32Array<ArrayBuffer>
  hudSyncAccumulator: number
}

// Advance simulation state and draw the stage and kit dock canvases for one animation frame
export function stepAndRenderFrame(frame: FrameContext, dtSec: number): void {
  const { runtime, canvasRef, kitCanvasRef, setStudioPlayheadMeasure, setGameSnapshot, scopeBuffer } =
    frame
  const activeMode = runtime.game.getMode()
  runtime.stage.step(dtSec)
  runtime.game.step(dtSec)
  const audioNowSec = runtime.clock.now().audioTimeSec
  runtime.songPlayback.visuals.step({ audioNowSec, dtSec })
  if (activeMode === 'synth') {
    runtime.avSynthVisual.step({
      dtSec,
      patch: runtime.avSynth.getPatch(),
    })
  } else if (activeMode === 'studio') {
    const audition = runtime.songPlayback.isAuditioning() ? runtime.songPlayback.stepAudition() : null
    frame.hudSyncAccumulator += dtSec
    if (audition && frame.hudSyncAccumulator >= 0.06) {
      frame.hudSyncAccumulator = 0
      setStudioPlayheadMeasure(audition.currentMeasure)
    }
    stepAndRenderStudioPreview({ runtime, canvas: frame.previewCanvasRef.current, audition, dtSec })
  }

  // Sync React HUD state ~12 times/sec during active gameplay to avoid 60fps React re-renders
  frame.hudSyncAccumulator += dtSec
  if (
    frame.hudSyncAccumulator >= 0.08 &&
    activeMode !== 'jam' &&
    activeMode !== 'synth' &&
    activeMode !== 'studio'
  ) {
    frame.hudSyncAccumulator = 0
    setGameSnapshot(runtime.game.getSnapshot())
  }

  const canvas = canvasRef.current
  if (canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const targetW = Math.max(1, Math.round(rect.width * dpr))
    const targetH = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.save()
      ctx.scale(dpr, dpr)
      if (activeMode === 'jam') {
        renderStage({
          ctx,
          width: rect.width,
          height: rect.height,
          state: runtime.stage,
        })
      } else if (activeMode === 'synth') {
        const hasScope = runtime.avSynth.getWaveformSamples(scopeBuffer)
        renderAvSynthStage({
          ctx,
          width: rect.width,
          height: rect.height,
          state: runtime.avSynthVisual,
          patch: runtime.avSynth.getPatch(),
          timeSec: runtime.clock.now().audioTimeSec,
          bpm: runtime.avSynth.getBpm(),
          waveformSamples: hasScope ? scopeBuffer : undefined,
        })
      } else {
        const rawBeat = runtime.game.transport.getRawBeat(
          runtime.clock.now().audioTimeSec,
        )
        if (activeMode === 'traversal') {
          const width = rect.width
          const height = rect.height
          renderTraversalWorld({
            ctx,
            width,
            height,
            session: runtime.game,
            rawBeat,
            backdrop: runtime.game.isCustomSongActive()
              ? (backdropCtx) =>
                  renderSongSynthStage({
                    ctx: backdropCtx,
                    width,
                    height,
                    layers: runtime.songPlayback.visuals.getLayers(),
                    timeSec: audioNowSec,
                    bpm: runtime.game.transport.getBpm(),
                  })
              : undefined,
          })
        } else {
          renderBossArena({
            ctx,
            width: rect.width,
            height: rect.height,
            session: runtime.game,
            rawBeat,
          })
        }
      }
      ctx.restore()
    }
  }

  // Render the spatial drum kit visualization in its dedicated bottom dock canvas
  const kitCanvas = kitCanvasRef.current
  if (kitCanvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = kitCanvas.getBoundingClientRect()
    const targetW = Math.max(1, Math.round(rect.width * dpr))
    const targetH = Math.max(1, Math.round(rect.height * dpr))
    if (kitCanvas.width !== targetW || kitCanvas.height !== targetH) {
      kitCanvas.width = targetW
      kitCanvas.height = targetH
    }
    const kitCtx = kitCanvas.getContext('2d')
    if (kitCtx) {
      kitCtx.save()
      kitCtx.scale(dpr, dpr)
      const rawBeat = runtime.game.transport.getRawBeat(
        runtime.clock.now().audioTimeSec,
      )
      renderSpatialKitCues({
        ctx: kitCtx,
        width: rect.width,
        height: rect.height,
        session: runtime.game,
        rawBeat,
        showCues: runtime.game.getShowSpatialCues(),
      })
      kitCtx.restore()
    }
  }
}
