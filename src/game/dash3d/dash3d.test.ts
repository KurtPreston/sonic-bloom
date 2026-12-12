import { describe, expect, it } from 'vitest'
import {
  BUILDER_WAMDAG_PALETTE,
  DEFAULT_WAMDAG_PALETTE,
  Wamdag3D,
} from '../traversal3d/wamdag3d'
import { DASH_WORLD_UNITS_PER_BEAT, dashBeatToWorldX } from './dashBuilder3d'

describe('Dash 3D building blocks', () => {
  it('constructs Wamdag3D with custom Builder palette and supports kick pose without errors', () => {
    const runner = new Wamdag3D()
    const builder = new Wamdag3D({ palette: BUILDER_WAMDAG_PALETTE })

    expect(DEFAULT_WAMDAG_PALETTE.lit).not.toBe(BUILDER_WAMDAG_PALETTE.lit)
    expect(runner.group.children.length).toBeGreaterThan(0)
    expect(builder.group.children.length).toBeGreaterThan(0)

    runner.update({
      stride: 0.5,
      jumpProgress: null,
      punchProgress: null,
      umbrellaActive: false,
      wince: false,
      kickProgress: 0.5,
    })
    expect(runner.rig.rightFoot.rotation.x).toBeLessThan(0)

    runner.dispose()
    builder.dispose()
  })

  it('maps Dash beats cleanly into world X relative to the Runner', () => {
    expect(dashBeatToWorldX(4, 4)).toBe(0)
    expect(dashBeatToWorldX(6, 4)).toBeCloseTo(2 * DASH_WORLD_UNITS_PER_BEAT, 5)
    expect(dashBeatToWorldX(3, 4)).toBeCloseTo(-DASH_WORLD_UNITS_PER_BEAT, 5)
  })
})
