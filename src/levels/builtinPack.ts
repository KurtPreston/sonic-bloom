import { LEAD_SHEET_251_XML, TWO_HAND_WARMUP_XML } from './builtinScores'
import { importMusicXml } from './musicXmlImporter'
import type { LevelPack } from './types'

export const BUILTIN_PACK_ID = 'builtin'

// Built-in pack: original sample levels only; copyrighted songs belong in external packs
export const BUILTIN_LEVEL_PACK: LevelPack = {
  id: BUILTIN_PACK_ID,
  title: 'Sonic Bloom Basics',
  description: 'Small original levels that ship with the game.',
  builtin: true,
  levels: [
    {
      id: 'builtin-two-hand-warmup',
      title: 'Two-Hand Warmup',
      description: 'A short grand-staff exercise: right-hand steps over left-hand bass notes.',
      tags: ['two-hand', 'grand-staff', 'warmup'],
      difficulty: 'beginner',
      load: async () =>
        importMusicXml(TWO_HAND_WARMUP_XML, {
          id: 'builtin-two-hand-warmup',
          title: 'Two-Hand Warmup',
        }),
    },
    {
      id: 'builtin-lead-sheet-251',
      title: 'Easy Two-Five-One',
      description: 'A jazz lead sheet with a synthesized left-hand chord accompaniment.',
      tags: ['lead-sheet', 'jazz', 'chords'],
      difficulty: 'easy',
      load: async () =>
        importMusicXml(LEAD_SHEET_251_XML, {
          id: 'builtin-lead-sheet-251',
          title: 'Easy Two-Five-One',
        }),
    },
  ],
}
