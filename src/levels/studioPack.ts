import {
  filterDashEligibleSongs,
  loadUserSongs,
  REPO_STUDIO_SONGS,
  type DashEligibleSong,
  type SongProject,
} from '../song'
import { listLevels, registerLevelPack, unregisterLevelPack } from './registry'
import type { LevelEntry, LevelPack } from './types'

export const BUILTIN_STUDIO_PACK_ID = 'builtin-studio'
export const USER_STUDIO_PACK_ID = 'user-studio'

function projectToLevelEntry(project: SongProject, extraTags: readonly string[]): LevelEntry {
  const tags = [...extraTags]
  if (project.instruments.some((inst) => inst.kind === 'drums')) {
    tags.push('drums')
  }
  if (project.instruments.some((inst) => inst.kind === 'synth')) {
    tags.push('synth')
  }
  return {
    id: project.id,
    title: project.title,
    description: project.description,
    tags,
    difficulty: 'easy',
    project,
  }
}

// Built-in Studio & gameplay arrangements exposed through the shared level-pack registry
export const BUILTIN_STUDIO_PACK: LevelPack = {
  id: BUILTIN_STUDIO_PACK_ID,
  title: 'Built-In Arrangements',
  description: 'Original multi-instrument Studio and Dash songs that ship with Sonic Bloom.',
  builtin: true,
  levels: REPO_STUDIO_SONGS.map((song) => projectToLevelEntry(song, ['studio', 'gameplay'])),
}

// Sync user-authored Studio songs into a dedicated level pack so all gameplay modes see them
export function syncUserStudioLevelPack(): void {
  const userSongs = loadUserSongs()
  if (userSongs.length === 0) {
    unregisterLevelPack(USER_STUDIO_PACK_ID)
    return
  }
  registerLevelPack({
    id: USER_STUDIO_PACK_ID,
    title: 'My Studio Songs',
    description: 'User-authored arrangements saved in Song Studio.',
    levels: userSongs.map((song) => projectToLevelEntry(song, ['studio', 'user'])),
  })
}

// List all Dash-eligible songs across built-in, user Studio, and external level packs
export function listDashLevels(): DashEligibleSong[] {
  syncUserStudioLevelPack()
  const seen = new Set<string>()
  const projects: SongProject[] = []
  for (const level of listLevels()) {
    if (!level.project || seen.has(level.project.id)) {
      continue
    }
    seen.add(level.project.id)
    projects.push(level.project)
  }
  return filterDashEligibleSongs(projects)
}
