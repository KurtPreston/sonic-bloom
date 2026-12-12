import { DEFAULT_AV_SYNTH_PRESETS } from '../synth'
import { createChordBlock } from './chords'
import {
  ALL_PRESET_CLIPS,
  createRooftopSprintSong,
  createSkylineHopSong,
  createStarterStudioSong,
} from './presets'
import type { SongProject } from './types'

const USER_SONGS_STORAGE_KEY = 'sonic-bloom:studio-user-songs:v1'
const ACTIVE_SONG_ID_STORAGE_KEY = 'sonic-bloom:studio-active-song-id:v1'

export interface StudioSongEntry {
  readonly project: SongProject
  readonly readOnly: boolean
}

// Built-in songs defined in the repository; always read-only (duplicate to edit)
export const REPO_STUDIO_SONGS: readonly SongProject[] = [
  createStarterStudioSong(),
  createSkylineHopSong(),
  createRooftopSprintSong(),
]

const REPO_SONG_IDS = new Set(REPO_STUDIO_SONGS.map((song) => song.id))

export function isRepoSong(songId: string): boolean {
  return REPO_SONG_IDS.has(songId)
}

function deepCloneSong(song: SongProject): SongProject {
  return JSON.parse(JSON.stringify(song)) as SongProject
}

// Create a fresh, editable user copy of any repo or user song
export function duplicateSongAsUserCopy(source: SongProject): SongProject {
  const clone = deepCloneSong(source)
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
  return {
    ...clone,
    id: `user-${suffix}`,
    title: `${source.title} (Copy)`,
  }
}

// Create a minimal blank playable user song ready for arrangement
export function createBlankUserSong(index = 1): SongProject {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`
  return {
    id: `user-${suffix}`,
    title: `Untitled Song ${index}`,
    description: 'Custom Studio arrangement',
    bpm: 96,
    beatsPerMeasure: 4,
    totalMeasures: 8,
    instruments: [
      {
        id: 'inst-drums',
        name: 'Player Kit',
        kind: 'drums',
        role: 'player',
        muted: false,
        solo: false,
        color: '#ff5a3c',
      },
      {
        id: 'inst-synth-1',
        name: 'Main Synth',
        kind: 'synth',
        role: 'backing',
        muted: false,
        solo: false,
        color: '#38bdf8',
        patch: DEFAULT_AV_SYNTH_PRESETS[0],
      },
    ],
    clips: ALL_PRESET_CLIPS,
    phaseLane: [
      {
        id: 'phase-1',
        startMeasure: 0,
        lengthMeasures: 4,
        title: 'Phase 1',
        kind: 'platformer',
        intensity: 1,
        passThreshold: 0.7,
      },
      {
        id: 'phase-2',
        startMeasure: 4,
        lengthMeasures: 4,
        title: 'Phase 2',
        kind: 'platformer',
        intensity: 2,
        passThreshold: 0.7,
      },
    ],
    chordLane: [
      createChordBlock({ id: 'ch-1', symbol: 'Am', startMeasure: 0, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-2', symbol: 'F', startMeasure: 2, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-3', symbol: 'C', startMeasure: 4, lengthMeasures: 2 }),
      createChordBlock({ id: 'ch-4', symbol: 'G', startMeasure: 6, lengthMeasures: 2 }),
    ],
    tracks: [
      {
        instrumentId: 'inst-drums',
        sequencerClips: [
          {
            id: 'pl-d-1',
            clipId: 'preset-drum-basic-rock',
            startMeasure: 0,
            lengthMeasures: 8,
          },
        ],
        controllerClips: [],
      },
      {
        instrumentId: 'inst-synth-1',
        sequencerClips: [],
        controllerClips: [],
      },
    ],
  }
}

// Load all user-created songs from localStorage
export function loadUserSongs(): SongProject[] {
  if (typeof window === 'undefined') {
    return []
  }
  try {
    const raw = window.localStorage.getItem(USER_SONGS_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.filter(
      (item): item is SongProject =>
        Boolean(item) &&
        typeof (item as SongProject).id === 'string' &&
        !isRepoSong((item as SongProject).id) &&
        Array.isArray((item as SongProject).instruments) &&
        Array.isArray((item as SongProject).tracks),
    )
  } catch {
    return []
  }
}

function persistUserSongs(songs: readonly SongProject[]): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(USER_SONGS_STORAGE_KEY, JSON.stringify(songs))
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

// Save or update a user song; repo songs are immutable and ignored
export function saveUserSong(project: SongProject): SongProject[] {
  if (isRepoSong(project.id)) {
    return loadUserSongs()
  }
  const existing = loadUserSongs()
  const idx = existing.findIndex((song) => song.id === project.id)
  const next =
    idx >= 0
      ? existing.map((song, i) => (i === idx ? deepCloneSong(project) : song))
      : [...existing, deepCloneSong(project)]
  persistUserSongs(next)
  return next
}

// Delete a user song by ID; repo songs cannot be deleted
export function deleteUserSong(songId: string): SongProject[] {
  if (isRepoSong(songId)) {
    return loadUserSongs()
  }
  const next = loadUserSongs().filter((song) => song.id !== songId)
  persistUserSongs(next)
  return next
}

// List all repo songs (read-only) followed by user songs (editable)
export function listStudioSongEntries(
  userSongs: readonly SongProject[] = loadUserSongs(),
): StudioSongEntry[] {
  return [
    ...REPO_STUDIO_SONGS.map((project) => ({ project, readOnly: true })),
    ...userSongs.map((project) => ({ project, readOnly: false })),
  ]
}

export function loadActiveStudioSongId(): string {
  if (typeof window === 'undefined') {
    return REPO_STUDIO_SONGS[0].id
  }
  try {
    return window.localStorage.getItem(ACTIVE_SONG_ID_STORAGE_KEY) ?? REPO_STUDIO_SONGS[0].id
  } catch {
    return REPO_STUDIO_SONGS[0].id
  }
}

export function saveActiveStudioSongId(songId: string): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(ACTIVE_SONG_ID_STORAGE_KEY, songId)
  } catch {
    // Ignore storage errors
  }
}
