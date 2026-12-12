import { BUILTIN_LEVEL_PACK } from './builtinPack'
import { BUILTIN_STUDIO_PACK } from './studioPack'
import type { LevelPack, RegisteredLevel } from './types'

const packs = new Map<string, LevelPack>()

// Register (or replace) a level pack; external/private packs use this to plug in
export function registerLevelPack(pack: LevelPack): void {
  const seen = new Set<string>()
  for (const level of pack.levels) {
    if (seen.has(level.id)) {
      throw new Error(`Level pack "${pack.id}" has duplicate level id "${level.id}"`)
    }
    if (!level.project && !level.load) {
      throw new Error(`Level "${level.id}" must provide a project or a load function`)
    }
    seen.add(level.id)
  }
  packs.set(pack.id, pack)
}

// Remove a pack; the built-in pack cannot be removed
export function unregisterLevelPack(packId: string): boolean {
  if (packs.get(packId)?.builtin) {
    return false
  }
  return packs.delete(packId)
}

export function listLevelPacks(): LevelPack[] {
  return [...packs.values()]
}

export function listLevels(packId?: string): RegisteredLevel[] {
  const sources = packId ? [packs.get(packId)] : [...packs.values()]
  return sources.flatMap((pack) =>
    pack ? pack.levels.map((level) => ({ ...level, packId: pack.id })) : [],
  )
}

export function getLevelById(levelId: string): RegisteredLevel | undefined {
  return listLevels().find((level) => level.id === levelId)
}

registerLevelPack(BUILTIN_LEVEL_PACK)
registerLevelPack(BUILTIN_STUDIO_PACK)
