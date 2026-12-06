import type { RefObject } from 'react'
import {
  renderBossArena,
  renderSpatialKitCues,
  renderTraversalWorld,
  type GameSessionSnapshot,
  type TraversalCameraPreset,
  type TraversalProjectionMode,
  type TraversalStage3D,
} from '../game'
import { renderAvSynthStage } from '../synth'
import { renderSongSynthStage } from '../song'
import { CanvasSizeTracker } from './canvasSizing'
import { stepAndRenderStudioPreview } from './studioPreviewFrame'
import { renderStage } from '../visual'
import type { JamRuntime } from './jamRuntime'

// Shared per-frame state and outputs the animation loop needs from JamSandbox
export interface FrameContext {
  readonly runtime: JamRuntime
  readonly canvasRef: RefObject<HTMLCanvasElement | null>
  readonly traversal3dRef: RefObject<TraversalStage3D | null>
  readonly cameraPresetRef: RefObject<TraversalCameraPreset>
  readonly cameraProjectionRef: RefObject<TraversalProjectionMode>
  readonly kitCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly previewCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly sizeTracker: CanvasSizeTracker
  readonly setStudioPlayheadMeasure: (measure: number | null) => void
  readonly setGameSnapshot: (snapshot: GameSessionSnapshot) => void
  readonly onFpsSample?: (fps: number) => void
  readonly scopeBuffer: Float32Array<ArrayBuffer>
  hudSyncAccumulator: number
  fpsAccumulatorSec: number
  fpsFrameCount: number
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

  // Sample smoothed FPS every ~0.5s for lightweight on-device performance telemetry
  if (frame.onFpsSample && dtSec > 0) {
    frame.fpsAccumulatorSec += dtSec
    frame.fpsFrameCount += 1
    if (frame.fpsAccumulatorSec >= 0.5) {
      const fps = Math.round(frame.fpsFrameCount / frame.fpsAccumulatorSec)
      frame.fpsAccumulatorSec = 0
      frame.fpsFrameCount = 0
      frame.onFpsSample(fps)
    }
  }

  // Render Traversal through the cel-shaded Three.js WebGL stage when active
  const traversal3d = frame.traversal3dRef.current
  if (activeMode === 'traversal' && traversal3d) {
    const rawBeat = runtime.game.transport.getRawBeat(runtime.clock.now().audioTimeSec)
    const synthLayers = runtime.game.isCustomSongActive()
      ? runtime.songPlayback.visuals.getLayers()
      : []
    const customSynthEnergy = synthLayers.reduce((sum, layer) => sum + layer.state.energy, 0)
    traversal3d.render({
      session: runtime.game,
      rawBeat,
      dtSec,
      cameraPreset: frame.cameraPresetRef.current,
      projection: frame.cameraProjectionRef.current,
      customSynthEnergy,
    })
  } else {
    const canvas = canvasRef.current
    if (canvas) {
      const { width, height, dpr } = frame.sizeTracker.syncCanvas(canvas)
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.save()
        ctx.scale(dpr, dpr)
        if (activeMode === 'jam') {
          renderStage({
            ctx,
            width,
            height,
            state: runtime.stage,
          })
        } else if (activeMode === 'synth') {
          const hasScope = runtime.avSynth.getWaveformSamples(scopeBuffer)
          renderAvSynthStage({
            ctx,
            width,
            height,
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
              width,
              height,
              session: runtime.game,
              rawBeat,
            })
          }
        }
        ctx.restore()
      }
    }
  }

  // Render the spatial drum kit visualization in its dedicated bottom dock canvas
  const kitCanvas = kitCanvasRef.current
  if (kitCanvas) {
    const { width, height, dpr } = frame.sizeTracker.syncCanvas(kitCanvas)
    const kitCtx = kitCanvas.getContext('2d')
    if (kitCtx) {
      kitCtx.save()
      kitCtx.scale(dpr, dpr)
      const rawBeat = runtime.game.transport.getRawBeat(
        runtime.clock.now().audioTimeSec,
      )
      renderSpatialKitCues({
        ctx: kitCtx,
        width,
        height,
        session: runtime.game,
        rawBeat,
        showCues: runtime.game.getShowSpatialCues(),
        dpr,
      })
      kitCtx.restore()
    }
  }
}
