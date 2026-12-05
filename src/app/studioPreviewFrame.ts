import { createTraversalCamera, renderTraversalWorld } from '../game'
import { renderSongSynthStage, type StudioAuditionState } from '../song'
import type { JamRuntime } from './jamRuntime'

// The preview canvas zooms independently of the main Traversal stage
const previewCamera = createTraversalCamera()

// Size a canvas to its CSS box at device pixel ratio and return its 2D context and CSS size
function prepareCanvas(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const rect = canvas.getBoundingClientRect()
  const targetW = Math.max(1, Math.round(rect.width * dpr))
  const targetH = Math.max(1, Math.round(rect.height * dpr))
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  const ctx = canvas.getContext('2d')
  return ctx ? { ctx, dpr, width: rect.width, height: rect.height } : null
}

// Keep the Studio level preview in step with audition playback and draw it to its panel canvas
export function stepAndRenderStudioPreview({
  runtime,
  canvas,
  audition,
  dtSec,
}: {
  runtime: JamRuntime
  canvas: HTMLCanvasElement | null
  audition: StudioAuditionState | null
  dtSec: number
}): void {
  const preview = runtime.levelPreview
  const project = runtime.songPlayback.getProject()
  if (!project) {
    return
  }

  // Library clips aren't placed in the arrangement, so they only drive the synth stage
  const playing = Boolean(audition?.playing && audition.kind !== 'library-clip')
  preview.sync({
    project,
    playing,
    arrangementBeat: audition?.currentBeat ?? 0,
    region: audition?.region ?? null,
  })
  preview.step(dtSec)

  if (!canvas) {
    return
  }
  const prepared = prepareCanvas(canvas)
  if (!prepared) {
    return
  }

  // Draw the synth stage, with the autoplaying level on top while the arrangement plays
  const { ctx, dpr, width, height } = prepared
  const timeSec = runtime.clock.now().audioTimeSec
  const drawStage = (stageCtx: CanvasRenderingContext2D) =>
    renderSongSynthStage({
      ctx: stageCtx,
      width,
      height,
      layers: runtime.songPlayback.visuals.getLayers(),
      timeSec,
      bpm: project.bpm,
    })
  ctx.save()
  ctx.scale(dpr, dpr)
  if (preview.isActive()) {
    renderTraversalWorld({
      ctx,
      width,
      height,
      session: preview.session,
      rawBeat: preview.session.transport.getRawBeat(timeSec),
      backdrop: drawStage,
      camera: previewCamera,
    })
  } else {
    drawStage(ctx)
  }
  ctx.restore()
}
