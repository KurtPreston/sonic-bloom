import { describe, expect, it } from 'vitest'
import { TRAVERSAL_SONGS } from '../../music-core'
import { TraversalCameraRig, computeCameraPresetPose } from './cameraRig'

describe('TraversalCameraRig', () => {
  const sampleSection = TRAVERSAL_SONGS[0].sections[0]

  it('frames side-scroller flat on Z and elevates smoothly for angled and overhead presets', () => {
    const side = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'side',
    })
    const angled = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'angled',
    })
    const overhead = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'overhead',
    })

    // Side preset looks straight down -Z at eye level
    expect(side.position.x).toBeCloseTo(side.target.x, 4)
    expect(side.position.y).toBeCloseTo(side.target.y, 4)
    expect(side.position.z).toBeGreaterThan(8)

    // Angled sits above and slightly behind hero; overhead sits high above the track
    expect(angled.position.y).toBeGreaterThan(side.position.y)
    expect(angled.position.x).toBeLessThan(side.position.x)
    expect(overhead.position.y).toBeGreaterThan(angled.position.y)
    expect(overhead.position.z).toBeLessThan(angled.position.z)
  })

  it('smoothly converges when switching presets over time', () => {
    const rig = new TraversalCameraRig()
    rig.step({ width: 1200, height: 600, section: sampleSection, preset: 'side', dtSec: 0.016 })
    const startY = rig.camera.position.y

    for (let i = 0; i < 60; i += 1) {
      rig.step({
        width: 1200,
        height: 600,
        section: sampleSection,
        preset: 'overhead',
        dtSec: 0.016,
      })
    }

    const expected = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'overhead',
    })
    expect(rig.camera.position.y).toBeGreaterThan(startY + 4)
    expect(rig.camera.position.distanceTo(expected.position)).toBeLessThan(0.25)
  })

  it('sweeps smoothly from orthographic (0) through telephoto to wide perspective (1)', () => {
    const rig = new TraversalCameraRig()
    const cam = rig.step({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'side',
      perspective: 0,
      dtSec: 0.016,
    })

    expect(rig.getActiveCamera()).toBe(rig.orthoCamera)
    expect(rig.orthoCamera.right - rig.orthoCamera.left).toBeCloseTo(cam.visibleBeatsWidth, 3)

    const telePose = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'side',
      perspective: 0.1,
    })
    const widePose = computeCameraPresetPose({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'side',
      perspective: 1,
    })

    expect(telePose.fov).toBeLessThan(widePose.fov)
    expect(telePose.position.z).toBeGreaterThan(widePose.position.z)

    rig.step({
      width: 1200,
      height: 600,
      section: sampleSection,
      preset: 'side',
      perspective: 0.5,
      dtSec: 0.016,
    })
    expect(rig.getActiveCamera()).toBe(rig.camera)
  })

  it('keeps ample Y-axis headroom above clouds even on wide short viewports', () => {
    const pose = computeCameraPresetPose({
      width: 1600,
      height: 520,
      section: sampleSection,
      preset: 'side',
      perspective: 0,
    })

    const visibleTopY = pose.target.y + pose.orthoHalfHeight
    const visibleBottomY = pose.target.y - pose.orthoHalfHeight
    // Clouds sit around y = 2.6..2.94; ensure clear space above them for top HUD / retry banner
    expect(visibleTopY).toBeGreaterThanOrEqual(4.0)
    // Ground (y = 0) still shows pit depth and beat ruler below it
    expect(visibleBottomY).toBeLessThanOrEqual(-1.1)
  })
})
