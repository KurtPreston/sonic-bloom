import type {
  AdaptiveMasteryConfig,
  ChordClusterTarget,
  ChordJudgmentResult,
  DifficultyMode,
  ExpectedPitchedNote,
  MeasureChunk,
  SongChart,
  TimingWindowsMs,
} from '../../music-core'

export type HandLock = 'left' | 'right' | 'both'

export type ActiveHand = 'left' | 'right' | 'both'

export type ClusterStatus = 'pending' | 'active' | 'hit' | 'missed'

export interface SheetMusicAdaptiveConfig extends AdaptiveMasteryConfig {
  // Left Hand -> Right Hand -> combined isolation ladder (defaults to enabled)
  readonly enablePartIsolation?: boolean
}

export interface SheetMusicSessionOptions {
  readonly chart: SongChart
  readonly adaptive?: SheetMusicAdaptiveConfig
  readonly difficulty?: DifficultyMode
  readonly windows?: TimingWindowsMs
  readonly chordRollMs?: number
  readonly instrumentId?: string
  readonly sectionIndex?: number
}

export interface SheetMusicClusterState {
  readonly cluster: ChordClusterTarget
  readonly status: ClusterStatus
  readonly matchedNotes: readonly number[]
}

export type AttemptTransition =
  | 'retry'
  | 'chunking'
  | 'next-chunk'
  | 'weave-back'
  | 'next-step'
  | 'next-section'
  | 'complete'

export interface SheetMusicAttemptOutcome {
  readonly passed: boolean
  readonly sectionIndex: number
  readonly stepLabel: string
  readonly attemptNumber: number
  readonly hits: number
  readonly total: number
  readonly accuracy: number
  readonly requiredAccuracy: number
  readonly extraNotes: number
  readonly effectiveBpm: number
  readonly tempoScaleAfter: number
  readonly transition: AttemptTransition
}

export interface SheetMusicSnapshot {
  readonly complete: boolean
  readonly sectionIndex: number
  readonly sectionId: string
  readonly sectionTitle: string
  readonly stepLabel: string
  readonly stepIndex: number
  readonly totalSteps: number
  readonly activeHand: ActiveHand
  readonly activeParts: readonly string[]
  readonly handLock: HandLock | null
  readonly chunk: MeasureChunk | null
  readonly difficulty: DifficultyMode
  readonly adaptiveEnabled: boolean
  readonly attemptNumber: number
  readonly attemptStartBeat: number
  readonly attemptEndBeat: number
  readonly localBeat: number
  readonly targetBpm: number
  readonly effectiveBpm: number
  readonly tempoScale: number
  readonly tempoOverrideBpm: number | null
  readonly clusters: readonly SheetMusicClusterState[]
  readonly activeClusters: readonly ChordClusterTarget[]
  readonly pendingClusters: readonly ChordClusterTarget[]
  readonly hitClusters: readonly ChordClusterTarget[]
  readonly missedClusters: readonly ChordClusterTarget[]
  readonly accuracy: number
  readonly requiredAccuracy: number
  readonly extraNotes: number
  // Notes for the inactive hand; beats are relative to attemptStartBeat
  readonly backingNotes: readonly ExpectedPitchedNote[]
}

export type SheetMusicNoteResult = ChordJudgmentResult | null
