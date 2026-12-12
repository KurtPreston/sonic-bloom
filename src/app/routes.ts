import type { ExperienceMode } from '../game'
import { getLevelById } from '../levels'
import { TRAVERSAL_SONGS } from '../music-core'
import { loadAllDashEligibleSongs } from '../song'

export interface AppRoute {
  readonly mode: ExperienceMode
  readonly songId?: string
  readonly levelId?: string
}

export type ModelViewerCharacterId = 'wamdag' | 'boots'

const VALID_MODEL_CHARACTERS = new Set<ModelViewerCharacterId>(['wamdag', 'boots'])

// Parse a /models or /models/:character route for the standalone 3D character viewer
export function parseModelViewerRoute(pathname: string): ModelViewerCharacterId | null {
  const segments = pathname
    .split('/')
    .map((segment) => segment.trim().toLowerCase())
    .filter((segment) => segment.length > 0)

  if (segments[0] !== 'models') {
    return null
  }
  const requested = segments[1] as ModelViewerCharacterId | undefined
  if (requested && VALID_MODEL_CHARACTERS.has(requested)) {
    return requested
  }
  return 'wamdag'
}

const VALID_TRAVERSAL_SONG_IDS = new Set(TRAVERSAL_SONGS.map((song) => song.id))
const DEFAULT_TRAVERSAL_SONG_ID = TRAVERSAL_SONGS[0]?.id ?? 'level-1-kick-snare'
const DEFAULT_DASH_SONG_ID = 'dash-skyline-hop'

// Resolve the default Dash song ID from currently available eligible songs
function getDefaultDashSongId(): string {
  const songs = loadAllDashEligibleSongs()
  const preferred = songs.find((song) => song.project.id === DEFAULT_DASH_SONG_ID)
  return preferred?.project.id ?? songs[0]?.project.id ?? DEFAULT_DASH_SONG_ID
}

// Parse a URL pathname into an ExperienceMode and optional validated Traversal/Dash song ID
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
  } else if (head === 'dash') {
    const requestedSong = segments[1]
    const eligible = loadAllDashEligibleSongs()
    const matched = requestedSong
      ? eligible.find((song) => song.project.id.toLowerCase() === requestedSong)
      : undefined
    return { mode: 'dash', songId: matched?.project.id ?? getDefaultDashSongId() }
  } else if (head === 'synth') {
    return { mode: 'synth' }
  } else if (head === 'studio') {
    return { mode: 'studio' }
  } else if (head === 'practice') {
    const levelId = segments[1]
    return levelId ? { mode: 'practice', levelId } : { mode: 'practice' }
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
  } else if (route.mode === 'dash') {
    const songId = route.songId ?? getDefaultDashSongId()
    return `/dash/${encodeURIComponent(songId)}`
  } else if (route.mode === 'synth') {
    return '/synth'
  } else if (route.mode === 'studio') {
    return '/studio'
  } else if (route.mode === 'practice') {
    return route.levelId ? `/practice/${encodeURIComponent(route.levelId)}` : '/practice'
  }
  return '/jam'
}

// Build a readable browser tab title for the active route
export function formatRouteTitle(route: AppRoute): string {
  if (route.mode === 'traversal') {
    const song = TRAVERSAL_SONGS.find((s) => s.id === route.songId)
    return song ? `Sonic Bloom — ${song.title}` : 'Sonic Bloom — Traversal'
  } else if (route.mode === 'dash') {
    const song = loadAllDashEligibleSongs().find((s) => s.project.id === route.songId)
    return song ? `Sonic Bloom — Dash · ${song.project.title}` : 'Sonic Bloom — Dash'
  } else if (route.mode === 'synth') {
    return 'Sonic Bloom — Synth Lab'
  } else if (route.mode === 'studio') {
    return 'Sonic Bloom — Song Studio'
  } else if (route.mode === 'practice') {
    const level = route.levelId ? getLevelById(route.levelId) : undefined
    return level ? `Sonic Bloom — ${level.title}` : 'Sonic Bloom — Sheet Music Practice'
  }
  return 'Sonic Bloom — Jam'
}
