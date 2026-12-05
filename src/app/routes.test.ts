import { describe, expect, it } from 'vitest'
import { formatRoutePath, formatRouteTitle, parseRoute } from './routes'

describe('app routes', () => {
  it('parses jam, synth, traversal (with or without level), boss, and fallback paths', () => {
    expect(parseRoute('/')).toEqual({ mode: 'jam' })
    expect(parseRoute('/jam')).toEqual({ mode: 'jam' })
    expect(parseRoute('/synth')).toEqual({ mode: 'synth' })
    expect(parseRoute('/studio')).toEqual({ mode: 'studio' })
    expect(parseRoute('/boss')).toEqual({ mode: 'boss' })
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
  })

  it('formats canonical paths and document titles for each route', () => {
    expect(formatRoutePath({ mode: 'jam' })).toBe('/jam')
    expect(formatRoutePath({ mode: 'synth' })).toBe('/synth')
    expect(formatRoutePath({ mode: 'studio' })).toBe('/studio')
    expect(formatRoutePath({ mode: 'boss' })).toBe('/boss')
    expect(formatRoutePath({ mode: 'traversal', songId: 'level-3-crash' })).toBe(
      '/traversal/level-3-crash',
    )
    expect(formatRouteTitle({ mode: 'synth' })).toBe('Sonic Bloom — Synth Lab')
    expect(formatRouteTitle({ mode: 'studio' })).toBe('Sonic Bloom — Song Studio')
    expect(formatRouteTitle({ mode: 'boss' })).toBe('Sonic Bloom — Boss Echo')
    expect(formatRouteTitle({ mode: 'traversal', songId: 'level-1-kick-snare' })).toContain(
      'Level 1',
    )
  })
})
