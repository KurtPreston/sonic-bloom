import { useEffect, useState } from 'react'
import { formatMidiNote } from '../input'
import type { PerformanceEvent, PerformanceEventBus } from '../music-core'

export interface DiagnosticsBarProps {
  readonly bus: PerformanceEventBus
  readonly fps: number | null
}

// Isolated live event & FPS readout so per-hit MIDI/pad events don't re-render JamSandbox
export function DiagnosticsBar({ bus, fps }: DiagnosticsBarProps) {
  const [lastEvent, setLastEvent] = useState<PerformanceEvent | null>(null)
  const [hitCount, setHitCount] = useState(0)

  useEffect(() => {
    return bus.subscribe((event) => {
      if (event.kind === 'note-on') {
        setLastEvent(event)
        setHitCount((count) => count + 1)
      }
    })
  }, [bus])

  const dispatchDeltaMs = lastEvent
    ? Math.max(0, lastEvent.receivedAtMs - lastEvent.realTimeMs).toFixed(1)
    : null

  return (
    <div className="diagnostics-bar">
      {fps !== null && <span>FPS: {fps}</span>}
      {lastEvent ? (
        <>
          <span>
            Last:{' '}
            <strong>
              {lastEvent.instrument === 'piano'
                ? 'piano'
                : (lastEvent.voice ?? 'UNMAPPED')}
            </strong>
            {lastEvent.midiNote !== undefined
              ? ` · MIDI ${formatMidiNote(lastEvent.midiNote)}`
              : ''}
            {lastEvent.midiChannel !== undefined
              ? ` (Ch ${lastEvent.midiChannel})`
              : ''}
          </span>
          <span>Vel: {Math.round(lastEvent.velocity * 100)}%</span>
          <span>Source: {lastEvent.source}</span>
          {dispatchDeltaMs !== null && <span>Input Δ: {dispatchDeltaMs} ms</span>}
          <span>Hits: {hitCount}</span>
        </>
      ) : (
        <span>Waiting for first hit · Drums &amp; Piano MIDI ready</span>
      )}
    </div>
  )
}
