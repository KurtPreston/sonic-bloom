import { describe, expect, it } from 'vitest'
import {
  formatRoutePath,
  formatRouteTitle,
  parseModelViewerRoute,
  parseRoute,
} from './routes'

describe('app routes', () => {
  it('parses jam, synth, studio, traversal (with or without level), and fallback paths', () => {
    expect(parseRoute('/')).toEqual({ mode: 'jam' })
    expect(parseRoute('/jam')).toEqual({ mode: 'jam' })
    expect(parseRoute('/synth')).toEqual({ mode: 'synth' })
    expect(parseRoute('/studio')).toEqual({ mode: 'studio' })
    expect(parseRoute('/boss')).toEqual({ mode: 'jam' })
    expect(parseRoute('/traversal')).toEqual({
      mode: 'traversal',
      songId: 'level-1-kick-snare',
    })
    expect(parseRoute('/traversal/level-2-hihat')).toEqual({
      mode: 'traversal',
      songId: 'level-2-hihat',
    })
    expect(parseRoute('/traversal/nonexistent-song')).toEqual({
      mode: 'traversal',
      songId: 'level-1-kick-snare',
    })
    expect(parseRoute('/unknown/page')).toEqual({ mode: 'jam' })
    expect(parseRoute('/practice')).toEqual({ mode: 'practice' })
    expect(parseRoute('/practice/builtin-two-hand-warmup')).toEqual({
      mode: 'practice',
      levelId: 'builtin-two-hand-warmup',
    })
    expect(parseRoute('/dash')).toEqual({
      mode: 'dash',
      songId: 'dash-skyline-hop',
    })
    expect(parseRoute('/dash/dash-rooftop-sprint')).toEqual({
      mode: 'dash',
      songId: 'dash-rooftop-sprint',
    })
    expect(parseRoute('/dash/nonexistent-dash-song')).toEqual({
      mode: 'dash',
      songId: 'dash-skyline-hop',
    })
  })

  it('formats canonical paths and document titles for each route', () => {
    expect(formatRoutePath({ mode: 'jam' })).toBe('/jam')
    expect(formatRoutePath({ mode: 'synth' })).toBe('/synth')
    expect(formatRoutePath({ mode: 'studio' })).toBe('/studio')
    expect(formatRoutePath({ mode: 'traversal', songId: 'level-3-crash' })).toBe(
      '/traversal/level-3-crash',
    )
    expect(formatRoutePath({ mode: 'dash' })).toBe('/dash/dash-skyline-hop')
    expect(formatRoutePath({ mode: 'dash', songId: 'dash-rooftop-sprint' })).toBe(
      '/dash/dash-rooftop-sprint',
    )
    expect(formatRoutePath({ mode: 'practice' })).toBe('/practice')
    expect(formatRoutePath({ mode: 'practice', levelId: 'builtin-two-hand-warmup' })).toBe(
      '/practice/builtin-two-hand-warmup',
    )
    expect(formatRouteTitle({ mode: 'dash', songId: 'dash-skyline-hop' })).toBe(
      'Sonic Bloom — Dash · Skyline Hop',
    )
    expect(formatRouteTitle({ mode: 'practice' })).toBe('Sonic Bloom — Sheet Music Practice')
    expect(formatRouteTitle({ mode: 'practice', levelId: 'builtin-two-hand-warmup' })).toBe(
      'Sonic Bloom — Two-Hand Warmup',
    )
    expect(formatRouteTitle({ mode: 'synth' })).toBe('Sonic Bloom — Synth Lab')
    expect(formatRouteTitle({ mode: 'studio' })).toBe('Sonic Bloom — Song Studio')
    expect(formatRouteTitle({ mode: 'traversal', songId: 'level-1-kick-snare' })).toContain(
      'Level 1',
    )
  })

  it('parses standalone /models character viewer routes', () => {
    expect(parseModelViewerRoute('/models')).toBe('wamdag')
    expect(parseModelViewerRoute('/models/wamdag')).toBe('wamdag')
    expect(parseModelViewerRoute('/models/boots')).toBe('boots')
    expect(parseModelViewerRoute('/models/unknown')).toBe('wamdag')
    expect(parseModelViewerRoute('/traversal')).toBeNull()
  })
})
