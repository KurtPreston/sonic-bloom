import type { DifficultyMode, DrumVoice, TimingPresetId } from '../../music-core'

export type DashRoleController = 'human' | 'ai'

export interface DashRoleAssignment {
  readonly drums: DashRoleController
  readonly melody: DashRoleController
}

export type DashDrumEncounterKind = 'wall' | 'nasty' | 'falling'

export type DashRunnerActionKind = 'kick' | 'smash' | 'hardhat' | 'spring'

export type DashFlubKind =
  | 'crash-block'
  | 'missed-jump'
  | 'missed-outline'
  | 'wall-bonk'
  | 'nasty-bonk'
  | 'head-bonk'

export type SpringboardStatus = 'matched' | 'too-high' | 'too-low' | 'extra'

export interface DashOutlineTarget {
  readonly id: string
  readonly beat: number
  readonly durationBeats: number
  readonly midiNote: number
  readonly label: string
  readonly y: number
  status: 'upcoming' | 'hit' | 'missed' | 'flubbed'
}

export interface DashPlacedSpringboard {
  readonly id: number
  readonly beat: number
  readonly midiNote: number
  readonly label: string
  readonly y: number
  readonly status: SpringboardStatus
  ageSec: number
}

export interface DashDrumEncounter {
  readonly id: string
  readonly beat: number
  readonly voice: DrumVoice
  readonly kind: DashDrumEncounterKind
  readonly y: number
  status: 'upcoming' | 'cleared' | 'missed'
  clearedAgeSec: number
}

export interface DashHazardSegment {
  readonly id: string
  readonly startBeat: number
  readonly endBeat: number
  readonly floorY: number
  readonly ceilingY: number
}

export interface DashTimedAction<K> {
  readonly kind: K
  ageSec: number
  readonly durationSec: number
}

export interface DashBuilderPose {
  readonly targetBeat: number
  readonly targetY: number
  readonly placeAgeSec: number
  readonly placeDurationSec: number
  readonly lastStatus: SpringboardStatus | null
}

export interface DashStats {
  readonly melodyHits: number
  readonly melodyFlubs: number
  readonly drumHits: number
  readonly drumMisses: number
  readonly streak: number
  readonly bestStreak: number
  readonly attempts: number
}

export interface DashSnapshot {
  readonly songId: string
  readonly songTitle: string
  readonly sectionIndex: number
  readonly sectionCount: number
  readonly sectionTitle: string
  readonly bpm: number
  readonly baseBpm: number
  readonly tempoScale: number
  readonly localBeat: number
  readonly totalSectionBeats: number
  readonly running: boolean
  readonly paused: boolean
  readonly songCompleted: boolean
  readonly difficulty: DifficultyMode
  readonly timingPreset: TimingPresetId
  readonly roles: DashRoleAssignment
  readonly stats: DashStats
  readonly lastFlub: DashFlubKind | null
  readonly lastFlubAgeSec: number | null
}

export interface DashAudioCallbacks {
  readonly onAiDrumHit?: (params: { readonly voice: DrumVoice; readonly velocity: number }) => void
  readonly onAiMelodyNote?: (params: {
    readonly midiNote: number
    readonly durationSec: number
    readonly velocity: number
  }) => void
  readonly onPhraseRestart?: (reason: DashFlubKind) => void
  readonly onSectionComplete?: (params: {
    readonly sectionIndex: number
    readonly songCompleted: boolean
  }) => void
}
