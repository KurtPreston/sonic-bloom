import {
  getLevelById,
  importMusicXml,
  listLevelPacks,
  registerLevelPack,
  type LevelEntry,
  type RegisteredLevel,
} from '../../levels'
import { extractMxlScore } from './mxl'

export const IMPORTED_PACK_ID = 'imported-session'
export const IMPORT_FILE_ACCEPT = '.musicxml,.xml,.mxl'

// Lowercase URL-safe slug used for imported level ids
export function slugifyLevelId(name: string): string {
  const slug = name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'score'
}

// Pick an id not already used by any registered level
export function uniqueImportedId(base: string, exists: (id: string) => boolean): string {
  const root = `import-${base}`
  let id = root
  for (let n = 2; exists(id); n += 1) {
    id = `${root}-${n}`
  }
  return id
}

// Add a level to the session-only imported pack (in memory; nothing is written to the repo)
export function addImportedLevel(level: LevelEntry): void {
  const existing = listLevelPacks().find((pack) => pack.id === IMPORTED_PACK_ID)
  registerLevelPack({
    id: IMPORTED_PACK_ID,
    title: 'Imported (this session)',
    description: 'Scores loaded from local files; kept in memory only.',
    levels: [...(existing?.levels ?? []), level],
  })
}

async function readScoreXml(file: File): Promise<string> {
  if (/\.mxl$/i.test(file.name)) {
    return extractMxlScore(await file.arrayBuffer())
  }
  return file.text()
}

// Parse a MusicXML / MXL file and register it as an imported level
export async function importScoreFile(file: File): Promise<RegisteredLevel> {
  const xml = await readScoreXml(file)
  const id = uniqueImportedId(slugifyLevelId(file.name), (candidate) => !!getLevelById(candidate))
  const project = importMusicXml(xml, { id, title: file.name.replace(/\.[^.]+$/, '') })
  addImportedLevel({
    id,
    title: project.title,
    tags: ['imported'],
    difficulty: 'medium',
    project,
  })
  const registered = getLevelById(id)
  if (!registered) {
    throw new Error('Imported level failed to register')
  }
  return registered
}
