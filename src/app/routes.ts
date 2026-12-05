import type { ExperienceMode } from '../game'
import { TRAVERSAL_SONGS } from '../music-core'

export interface AppRoute {
  readonly mode: ExperienceMode
  readonly songId?: string
}

const VALID_TRAVERSAL_SONG_IDS = new Set(TRAVERSAL_SONGS.map((song) => song.id))
const DEFAULT_TRAVERSAL_SONG_ID = TRAVERSAL_SONGS[0]?.id ?? 'level-1-kick-snare'

// Parse a URL pathname into an ExperienceMode and optional validated Traversal song ID
export function parseRoute(pathname: string): AppRoute {
  const segments = pathname
    .split('/')
    .map((segment) => segment.trim().toLowerCase())
    .filter((segment) => segment.length > 0)

  const head = segments[0]
  if (head === 'traversal') {
    const requestedSong = segments[1]
    const songId =
      requestedSong && VALID_TRAVERSAL_SONG_IDS.has(requestedSong)
        ? requestedSong
        : DEFAULT_TRAVERSAL_SONG_ID
    return { mode: 'traversal', songId }
  } else if (head === 'boss') {
    return { mode: 'boss' }
  } else if (head === 'synth') {
    return { mode: 'synth' }
  } else if (head === 'studio') {
    return { mode: 'studio' }
  }

  return { mode: 'jam' }
}

// Format an AppRoute into a clean canonical pathname
export function formatRoutePath(route: AppRoute): string {
  if (route.mode === 'traversal') {
    const songId =
      route.songId && VALID_TRAVERSAL_SONG_IDS.has(route.songId)
        ? route.songId
        : DEFAULT_TRAVERSAL_SONG_ID
    return `/traversal/${songId}`
  } else if (route.mode === 'boss') {
    return '/boss'
  } else if (route.mode === 'synth') {
    return '/synth'
  } else if (route.mode === 'studio') {
    return '/studio'
  }
  return '/jam'
}

// Build a readable browser tab title for the active route
export function formatRouteTitle(route: AppRoute): string {
  if (route.mode === 'traversal') {
    const song = TRAVERSAL_SONGS.find((s) => s.id === route.songId)
    return song ? `Sonic Bloom — ${song.title}` : 'Sonic Bloom — Traversal'
  } else if (route.mode === 'boss') {
    return 'Sonic Bloom — Boss Echo'
  } else if (route.mode === 'synth') {
    return 'Sonic Bloom — Synth Lab'
  } else if (route.mode === 'studio') {
    return 'Sonic Bloom — Song Studio'
  }
  return 'Sonic Bloom — Jam'
}
