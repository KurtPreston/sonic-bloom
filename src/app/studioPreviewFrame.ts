import type { TraversalStage3D } from '../game'
import type { StudioAuditionState } from '../song'
import type { JamRuntime } from './jamRuntime'

// Keep the Studio level preview in step with audition playback and render it via Three.js
export function stepAndRenderStudioPreview({
  runtime,
  previewStage3d,
  audition,
  dtSec,
}: {
  runtime: JamRuntime
  previewStage3d: TraversalStage3D | null
  audition: StudioAuditionState | null
  dtSec: number
}): void {
  const preview = runtime.levelPreview
  const project = runtime.songPlayback.getProject()
  if (!project) {
    return
  }

  // Library clips aren't placed in the arrangement, so they only drive synth energy
  const playing = Boolean(audition?.playing && audition.kind !== 'library-clip')
  preview.sync({
    project,
    playing,
    arrangementBeat: audition?.currentBeat ?? 0,
    region: audition?.region ?? null,
  })
  preview.step(dtSec)

  if (!previewStage3d) {
    return
  }

  const timeSec = runtime.clock.now().audioTimeSec
  const rawBeat = preview.session.transport.getRawBeat(timeSec)
  const synthLayers = runtime.songPlayback.visuals.getLayers()
  const customSynthEnergy = synthLayers.reduce((sum, layer) => sum + layer.state.energy, 0)

  previewStage3d.render({
    session: preview.session,
    rawBeat,
    dtSec,
    cameraPreset: 'side',
    cameraPerspective: 0,
    customSynthEnergy,
  })
}
