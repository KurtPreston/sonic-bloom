import { useEffect, useRef } from 'react'

export interface StepGridRow {
  readonly key: string
  readonly label: string
  readonly labelColor?: string
  readonly activeColor: string
}

interface StepGridProps {
  readonly rows: readonly StepGridRow[]
  readonly steps: number
  readonly activeStepIdx: number
  readonly progress: number | null
  readonly readOnly: boolean
  readonly isCellActive: (rowKey: string, stepIdx: number) => boolean
  readonly onSetCell: (params: {
    readonly rowKey: string
    readonly stepIdx: number
    readonly active: boolean
  }) => void
}

// Touch- and mouse-friendly step grid with swipe/drag painting and sticky row labels
export function StepGrid({
  rows,
  steps,
  activeStepIdx,
  progress,
  readOnly,
  isCellActive,
  onSetCell,
}: StepGridProps) {
  const paintRef = useRef<{
    readonly mode: 'add' | 'remove'
    readonly visited: Set<string>
  } | null>(null)
  const onSetCellRef = useRef(onSetCell)
  onSetCellRef.current = onSetCell

  // Track pointer movement across cells for touch & mouse drag painting
  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const paint = paintRef.current
      if (!paint) {
        return
      }
      const target = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-step-cell]')
      if (!target) {
        return
      }
      const rowKey = target.dataset.rowKey
      const stepStr = target.dataset.stepIdx
      if (!rowKey || stepStr === undefined) {
        return
      }
      const stepIdx = Number(stepStr)
      const cellId = `${rowKey}:${stepIdx}`
      if (paint.visited.has(cellId)) {
        return
      }
      paint.visited.add(cellId)
      onSetCellRef.current({
        rowKey,
        stepIdx,
        active: paint.mode === 'add',
      })
    }

    const endPaint = () => {
      paintRef.current = null
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', endPaint)
    window.addEventListener('pointercancel', endPaint)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', endPaint)
      window.removeEventListener('pointercancel', endPaint)
    }
  }, [])

  return (
    <div className="studio-step-grid-scroll">
      <div className="studio-step-grid">
        {/* Smooth vertical progress line aligned over the step-cell track (60px label + 8px gap) */}
        {progress !== null && (
          <div
            className="studio-clip-playhead"
            style={{ left: `calc(68px + (100% - 68px) * ${progress})` }}
          />
        )}

        {rows.map((row) => (
          <div key={row.key} className="studio-step-row">
            <span
              className="studio-step-label"
              style={row.labelColor ? { color: row.labelColor } : undefined}
            >
              {row.label}
            </span>
            <div className="studio-step-cells">
              {Array.from({ length: steps }, (_, stepIdx) => {
                const active = isCellActive(row.key, stepIdx)
                const cellId = `${row.key}:${stepIdx}`
                return (
                  <button
                    key={stepIdx}
                    type="button"
                    data-step-cell=""
                    data-row-key={row.key}
                    data-step-idx={stepIdx}
                    aria-label={`${row.label} step ${stepIdx + 1}`}
                    aria-pressed={active}
                    className={`studio-step-cell ${active ? 'active' : ''} ${
                      stepIdx === activeStepIdx ? 'playing-step' : ''
                    } ${
                      stepIdx % 8 === 0
                        ? 'bar-start'
                        : stepIdx % 2 === 0
                          ? 'beat-start'
                          : ''
                    }`}
                    style={active ? { background: row.activeColor } : undefined}
                    onPointerDown={(e) => {
                      if (readOnly || e.button !== 0) {
                        return
                      }
                      e.preventDefault()
                      const nextActive = !active
                      paintRef.current = {
                        mode: nextActive ? 'add' : 'remove',
                        visited: new Set([cellId]),
                      }
                      onSetCell({ rowKey: row.key, stepIdx, active: nextActive })
                    }}
                    onKeyDown={(e) => {
                      if (readOnly) {
                        return
                      }
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSetCell({ rowKey: row.key, stepIdx, active: !active })
                      }
                    }}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
