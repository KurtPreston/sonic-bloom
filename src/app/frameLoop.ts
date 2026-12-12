import type { RefObject } from 'react'
import {
  renderSpatialKitCues,
  type DashSnapshot,
  type DashStage3D,
  type GameSessionSnapshot,
  type TraversalCameraPreset,
  type TraversalStage3D,
} from '../game'
import type { SynthStage3D } from '../synth'
import { CanvasSizeTracker } from './canvasSizing'
import { stepAndRenderStudioPreview } from './studioPreviewFrame'
import { renderStage } from '../visual'
import type { JamRuntime } from './jamRuntime'

// Shared per-frame state and outputs the animation loop needs from JamSandbox
export interface FrameContext {
  readonly runtime: JamRuntime
  readonly canvasRef: RefObject<HTMLCanvasElement | null>
  readonly traversal3dRef: RefObject<TraversalStage3D | null>
  readonly dash3dRef: RefObject<DashStage3D | null>
  readonly previewTraversal3dRef: RefObject<TraversalStage3D | null>
  readonly synth3dRef: RefObject<SynthStage3D | null>
  readonly cameraPresetRef: RefObject<TraversalCameraPreset>
  readonly cameraPerspectiveRef: RefObject<number>
  readonly kitCanvasRef: RefObject<HTMLCanvasElement | null>
  readonly sizeTracker: CanvasSizeTracker
  readonly setStudioPlayheadMeasure: (measure: number | null) => void
  readonly setGameSnapshot: (snapshot: GameSessionSnapshot) => void
  readonly setDashSnapshot: (snapshot: DashSnapshot) => void
  readonly onFpsSample?: (fps: number) => void
  readonly scopeBuffer: Float32Array<ArrayBuffer>
  hudSyncAccumulator: number
  fpsAccumulatorSec: number
  fpsFrameCount: number
}

// Advance simulation state and draw the stage and kit dock canvases for one animation frame
export function stepAndRenderFrame(frame: FrameContext, dtSec: number): void {
  const {
    runtime,
    canvasRef,
    kitCanvasRef,
    setStudioPlayheadMeasure,
    setGameSnapshot,
    setDashSnapshot,
    scopeBuffer,
  } = frame
  const activeMode = runtime.game.getMode()
  runtime.stage.step(dtSec)
  if (activeMode === 'dash') {
    runtime.dash.step(dtSec)
  } else {
    runtime.game.step(dtSec)
  }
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
    stepAndRenderStudioPreview({
      runtime,
      previewStage3d: frame.previewTraversal3dRef.current,
      audition,
      dtSec,
    })
  }

  // Sync React HUD state ~12 times/sec during active gameplay to avoid 60fps React re-renders
  frame.hudSyncAccumulator += dtSec
  if (frame.hudSyncAccumulator >= 0.08 && activeMode === 'dash') {
    frame.hudSyncAccumulator = 0
    setDashSnapshot(runtime.dash.getSnapshot())
  } else if (
    frame.hudSyncAccumulator >= 0.08 &&
    activeMode !== 'jam' &&
    activeMode !== 'synth' &&
    activeMode !== 'studio' &&
    activeMode !== 'practice'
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

  // Render active stage: Traversal, Dash, and Synth Lab use Three.js; Jam uses lightweight Canvas 2D
  if (activeMode === 'dash') {
    const dash3d = frame.dash3dRef.current
    if (dash3d) {
      dash3d.render({
        session: runtime.dash,
        dtSec,
        cameraPreset: frame.cameraPresetRef.current,
        cameraPerspective: frame.cameraPerspectiveRef.current,
      })
    }
  } else if (activeMode === 'traversal') {
    const traversal3d = frame.traversal3dRef.current
    if (traversal3d) {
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
        cameraPerspective: frame.cameraPerspectiveRef.current,
        customSynthEnergy,
      })
    }
  } else if (activeMode === 'synth') {
    const synth3d = frame.synth3dRef.current
    if (synth3d) {
      const hasScope = runtime.avSynth.getWaveformSamples(scopeBuffer)
      synth3d.render({
        state: runtime.avSynthVisual,
        patch: runtime.avSynth.getPatch(),
        timeSec: runtime.clock.now().audioTimeSec,
        bpm: runtime.avSynth.getBpm(),
        waveformSamples: hasScope ? scopeBuffer : undefined,
      })
    }
  } else if (activeMode === 'jam') {
    const canvas = canvasRef.current
    if (canvas) {
      const { width, height, dpr } = frame.sizeTracker.syncCanvas(canvas)
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.save()
        ctx.scale(dpr, dpr)
        renderStage({
          ctx,
          width,
          height,
          state: runtime.stage,
        })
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
