import type { SongProject } from '../song/types'

export type LevelDifficulty = 'beginner' | 'easy' | 'medium' | 'hard' | 'expert'

export interface LevelEntry {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly composer?: string
  readonly tags: readonly string[]
  readonly difficulty: LevelDifficulty
  // Eager project; omit when `load` is provided
  readonly project?: SongProject
  // Lazy loader for large or externally fetched levels (e.g. private MusicXML packs)
  readonly load?: () => Promise<SongProject>
}

export interface LevelPack {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly builtin?: boolean
  readonly levels: readonly LevelEntry[]
}

// A level as exposed by the registry, annotated with the pack that supplied it
export interface RegisteredLevel extends LevelEntry {
  readonly packId: string
}
