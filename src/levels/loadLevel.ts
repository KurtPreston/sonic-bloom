import type { SongProject } from '../song/types'
import type { LevelEntry } from './types'

// Resolve a level's SongProject, awaiting its lazy loader when present
export async function loadLevelProject(level: LevelEntry): Promise<SongProject> {
  if (level.project) {
    return level.project
  }
  if (level.load) {
    return level.load()
  }
  throw new Error(`Level "${level.id}" has no project or loader`)
}
