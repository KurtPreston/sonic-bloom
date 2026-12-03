import { useState } from 'react'
import type { PlaytestTelemetryStore } from '../telemetry/playtestTelemetry'

export interface TelemetryDrawerProps {
  readonly store: PlaytestTelemetryStore
  readonly activeSongId: string
  readonly onClose: () => void
}

function downloadFile({
  filename,
  content,
  mimeType,
}: {
  filename: string
  content: string
  mimeType: string
}): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

// Slide-out drawer showing playtest section pass rates, spike flags, and JSON/CSV export
export function TelemetryDrawer({ store, activeSongId, onClose }: TelemetryDrawerProps) {
  const [playerTag, setPlayerTag] = useState(() => store.getPlayerTag())
  const [filterSongOnly, setFilterSongOnly] = useState(true)
  const [, setRevision] = useState(0)

  const records = store.getRecords()
  const summaries = store.summarize(filterSongOnly ? activeSongId : undefined)

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer telemetry-drawer"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        <div className="drawer-header">
          <h2>Playtest Telemetry</h2>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>

        <section className="drawer-section">
          <h3>Playtester Tag</h3>
          <div className="drawer-row">
            <input
              type="text"
              className="telemetry-input"
              value={playerTag}
              placeholder="e.g. Player 1"
              onChange={(e) => {
                setPlayerTag(e.target.value)
                store.setPlayerTag(e.target.value)
              }}
            />
            <span className="hint-text">{records.length} attempts logged</span>
          </div>
          <p className="hint-text">
            Every section attempt + raw MIDI hit timing is saved to browser storage and auto-logged
            to <code>playtest-logs/attempts.jsonl</code> during <code>pnpm dev</code>.
          </p>
        </section>

        <section className="drawer-section">
          <div className="drawer-row">
            <h3>Section Pass Rates (Target: 60–70%+)</h3>
            <label className="telemetry-filter">
              <input
                type="checkbox"
                checked={filterSongOnly}
                onChange={(e) => {
                  setFilterSongOnly(e.target.checked)
                }}
              />
              Current song
            </label>
          </div>

          {summaries.length === 0 ? (
            <p className="hint-text">
              No attempts recorded yet. Play through a section to see pass rates and difficulty
              spike flags.
            </p>
          ) : (
            <div className="telemetry-table">
              {summaries.map((row) => (
                <div
                  key={`${row.songId}-${row.songVersion}-${row.sectionId}`}
                  className={`telemetry-row${row.isDifficultySpike ? ' is-spike' : ''}`}
                >
                  <div className="telemetry-row-title">
                    <strong>{row.sectionTitle}</strong>
                    <span className="hint-text">v{row.songVersion}</span>
                    {row.isDifficultySpike && <span className="spike-badge">SPIKE</span>}
                  </div>
                  <div className="telemetry-row-metrics">
                    <span>
                      1st pass:{' '}
                      <strong>
                        {row.firstAttemptPassRatePct === null
                          ? '—'
                          : `${row.firstAttemptPassRatePct}%`}
                      </strong>{' '}
                      ({row.firstAttemptPasses}/{row.firstAttempts})
                    </span>
                    <span>Avg acc: {row.avgAccuracyPct}%</span>
                    {row.avgShadowedHits > 0 && <span>Thrash: {row.avgShadowedHits}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="drawer-section">
          <h3>Export Raw Data</h3>
          <div className="drawer-row">
            <button
              type="button"
              className="btn-primary"
              disabled={records.length === 0}
              onClick={() => {
                downloadFile({
                  filename: `sonic-bloom-telemetry-${Date.now()}.json`,
                  content: store.exportJson(),
                  mimeType: 'application/json',
                })
              }}
            >
              Export JSON (Raw Hits)
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={records.length === 0}
              onClick={() => {
                downloadFile({
                  filename: `sonic-bloom-telemetry-${Date.now()}.csv`,
                  content: store.exportCsv(),
                  mimeType: 'text/csv',
                })
              }}
            >
              Export CSV
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={records.length === 0}
              onClick={() => {
                store.clear()
                setRevision((r) => r + 1)
              }}
            >
              Clear
            </button>
          </div>
        </section>
      </aside>
    </div>
  )
}
