import type { JudgmentResult } from './judgment'

export type ConsequencePolicyId = 'flow' | 'energy' | 'challenge'

// Shared difficulty model across gameplay modes: learn adapts on flubs, hardcore restarts the phrase
export type DifficultyMode = 'learn' | 'hardcore'

export interface DifficultyModeInfo {
  readonly id: DifficultyMode
  readonly label: string
  readonly description: string
}

export const DIFFICULTY_MODES: readonly DifficultyModeInfo[] = [
  {
    id: 'learn',
    label: 'Learn',
    description: 'Adapts by simplifying or slowing phrases when you flub',
  },
  {
    id: 'hardcore',
    label: 'Hardcore',
    description: 'One flub restarts the current phrase from the beginning',
  },
]

export interface PerformanceStats {
  readonly score: number
  readonly streak: number
  readonly bestStreak: number
  readonly perfectCount: number
  readonly goodCount: number
  readonly missCount: number
  readonly extraCount: number
  readonly energy: number
  readonly failed: boolean
  readonly lastJudgment: JudgmentResult | null
}

export function createInitialPerformanceStats(): PerformanceStats {
  return {
    score: 0,
    streak: 0,
    bestStreak: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    extraCount: 0,
    energy: 0.75,
    failed: false,
    lastJudgment: null,
  }
}

export interface ApplyJudgmentParams {
  readonly state: PerformanceStats
  readonly judgment: JudgmentResult
  readonly policy: ConsequencePolicyId
}

// Pure reducer applying a judgment under the selected consequence policy (Flow, Energy, or Challenge)
export function applyJudgmentToStats({
  state,
  judgment,
  policy,
}: ApplyJudgmentParams): PerformanceStats {
  if (state.failed) {
    return state
  }

  if (judgment.grade === 'perfect') {
    const streak = state.streak + 1
    const bonus = Math.min(4, 1 + Math.floor(streak / 8))
    return {
      ...state,
      score: state.score + 100 * bonus,
      streak,
      bestStreak: Math.max(state.bestStreak, streak),
      perfectCount: state.perfectCount + 1,
      energy: Math.min(1, state.energy + 0.09),
      lastJudgment: judgment,
    }
  }

  if (judgment.grade === 'good') {
    const streak = state.streak + 1
    return {
      ...state,
      score: state.score + 60,
      streak,
      bestStreak: Math.max(state.bestStreak, streak),
      goodCount: state.goodCount + 1,
      energy: Math.min(1, state.energy + 0.04),
      lastJudgment: judgment,
    }
  }

  if (judgment.grade === 'extra') {
    // Extra notes remain expressive; mild energy dip only in Challenge mode
    const energyDelta = policy === 'challenge' ? -0.04 : 0
    return {
      ...state,
      extraCount: state.extraCount + 1,
      energy: Math.max(0.05, state.energy + energyDelta),
      lastJudgment: judgment,
    }
  }

  // Miss handling varies by policy so P2 can compare forgiveness vs. high-stakes retry
  const energyDrain =
    policy === 'flow' ? 0.04 : policy === 'energy' ? 0.14 : 0.28
  const nextEnergy = Math.max(0, state.energy - energyDrain)
  const failed = policy === 'challenge' && nextEnergy <= 0.001

  return {
    ...state,
    streak: 0,
    missCount: state.missCount + 1,
    energy: policy === 'flow' ? Math.max(0.25, nextEnergy) : nextEnergy,
    failed,
    lastJudgment: judgment,
  }
}

export function computeAccuracyPercent(stats: PerformanceStats): number {
  const total = stats.perfectCount + stats.goodCount + stats.missCount
  if (total === 0) {
    return 100
  }
  const weighted = stats.perfectCount + stats.goodCount * 0.7
  return Math.round((weighted / total) * 100)
}
