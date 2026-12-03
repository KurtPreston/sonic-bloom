import type { SectionProgressSnapshot } from '../music-core'

type ProgressSection = SectionProgressSnapshot['sections'][number]

interface SectionGroup {
  readonly label: string | null
  readonly sections: ProgressSection[]
}

// Gather consecutive sections that share a curriculum group label
function groupSections(sections: readonly ProgressSection[]): SectionGroup[] {
  const groups: SectionGroup[] = []
  for (const sec of sections) {
    const last = groups[groups.length - 1]
    if (sec.group && last && last.label === sec.group) {
      last.sections.push(sec)
    } else {
      groups.push({ label: sec.group ?? null, sections: [sec] })
    }
  }
  return groups
}

// Grow width gently with length so 1-bar lessons stay readable next to 8-bar runs
const segmentWeight = (measures: number): number => 1 + Math.log2(Math.max(1, measures))

// Grouped steps show only their code (e.g. "1a", "4c · 8b"); ungrouped sections keep full titles
function segmentLabel(sec: ProgressSection): string {
  if (!sec.group) {
    return `${sec.title} · ${sec.measures}b`
  }
  const code = sec.title.split(' ')[0]
  return sec.measures > 1 ? `${code} · ${sec.measures}b` : code
}

// Segmented song progress bar, grouped by curriculum section when charts provide groups
export function SongProgressTrack({
  progress,
  activeFillPct,
  onSelectSection,
}: {
  progress: SectionProgressSnapshot
  activeFillPct: number
  onSelectSection?: (sectionIndex: number) => void
}) {
  const groups = groupSections(progress.sections)
  return (
    <div
      className="song-progress-track"
      role="progressbar"
      aria-label="Song section progress"
      aria-valuenow={progress.completedSections.length}
      aria-valuemin={0}
      aria-valuemax={progress.totalSections}
    >
      {groups.map((group) => {
        const weight = group.sections.reduce((sum, s) => sum + segmentWeight(s.measures), 0)
        const groupActive = group.sections.some((s) => s.index === progress.sectionIndex)
        return (
          <div
            key={group.sections[0].id}
            className={`song-group${groupActive ? ' is-active' : ''}`}
            style={{ flexGrow: weight }}
          >
            {group.label && <span className="song-group-label">{group.label}</span>}
            <div className="song-group-segments">
              {group.sections.map((sec) => {
                // Resolve per-segment state: done, active, or retrying
                const isDone = progress.completedSections.includes(sec.index)
                const isActive = sec.index === progress.sectionIndex
                const isRetrying = isActive && progress.attemptNumber > 1
                const fillWidth = isDone ? 100 : isActive ? activeFillPct : 0
                const segClass = [
                  'song-segment',
                  isDone ? 'is-done' : '',
                  isActive ? 'is-active' : '',
                  isRetrying ? 'is-retrying' : '',
                ]
                  .filter(Boolean)
                  .join(' ')
                return (
                  <button
                    key={sec.id}
                    type="button"
                    className={segClass}
                    style={{ flexGrow: segmentWeight(sec.measures) }}
                    title={`Jump to ${sec.title} (${sec.measures} bars)`}
                    onClick={() => {
                      onSelectSection?.(sec.index)
                    }}
                  >
                    <span className="song-segment-fill" style={{ width: `${fillWidth}%` }} />
                    <span className="song-segment-label">{segmentLabel(sec)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
