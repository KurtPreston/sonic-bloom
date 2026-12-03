import { TRAVERSAL_SONGS, type PerformanceStats, type SectionProgressSnapshot } from '../music-core'

export interface LevelCompleteModalProps {
  readonly songId: string
  readonly stats: PerformanceStats
  readonly progress: SectionProgressSnapshot
  readonly bossName?: string
  readonly onNextLevel: (nextSongId: string) => void
  readonly onReplay: () => void
  readonly onDismiss: () => void
}

function computeRank(accuracyPct: number): { readonly grade: string; readonly label: string } {
  if (accuracyPct >= 92) {
    return { grade: 'S', label: 'Master Groove' }
  } else if (accuracyPct >= 82) {
    return { grade: 'A', label: 'Locked In' }
  } else if (accuracyPct >= 70) {
    return { grade: 'B', label: 'Solid Pocket' }
  }
  return { grade: 'C', label: 'Level Cleared' }
}

// Encouraging end-of-level score summary shown after defeating the boss / finishing a level
export function LevelCompleteModal({
  songId,
  stats,
  progress,
  bossName,
  onNextLevel,
  onReplay,
  onDismiss,
}: LevelCompleteModalProps) {
  const judged = stats.perfectCount + stats.goodCount + stats.missCount
  const accuracyPct =
    judged === 0 ? 100 : Math.round(((stats.perfectCount + stats.goodCount) / judged) * 100)
  const rank = computeRank(accuracyPct)

  const currentIdx = TRAVERSAL_SONGS.findIndex((s) => s.id === songId)
  const nextSong =
    currentIdx >= 0 && currentIdx < TRAVERSAL_SONGS.length - 1
      ? TRAVERSAL_SONGS[currentIdx + 1]
      : null

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Level Complete">
      <div className="level-complete-card">
        {bossName && (
          <div className="boss-defeated-pill">{bossName.toUpperCase()} DEFEATED!</div>
        )}
        <h2>{progress.chartTitle}</h2>
        <p className="level-complete-sub">
          All {progress.totalSections} sections cleared · {rank.label}
        </p>

        <div className="level-complete-grid">
          <div className="level-stat">
            <span className="level-stat-label">Rank</span>
            <strong className="level-stat-rank">{rank.grade}</strong>
          </div>
          <div className="level-stat">
            <span className="level-stat-label">Accuracy</span>
            <strong>{accuracyPct}%</strong>
          </div>
          <div className="level-stat">
            <span className="level-stat-label">Score</span>
            <strong>{stats.score.toLocaleString()}</strong>
          </div>
          <div className="level-stat">
            <span className="level-stat-label">Best Streak</span>
            <strong>{stats.bestStreak}</strong>
          </div>
        </div>

        <div className="level-complete-actions">
          {nextSong && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onNextLevel(nextSong.id)
              }}
            >
              Next: {nextSong.title}
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onReplay}>
            Replay Level
          </button>
          <button type="button" className="btn-ghost" onClick={onDismiss}>
            Keep Grooving
          </button>
        </div>
      </div>
    </div>
  )
}
