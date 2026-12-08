import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { findPlayerStream } from '../../game/sheetMusic'
import { getLevelById } from '../../levels'
import { GrandStaffCanvas } from '../../visual/grandStaff'
import { Badge } from '../../ui'
import type { JamRuntime } from '../jamRuntime'
import { LevelPicker } from './LevelPicker'
import { PracticeControls } from './PracticeControls'
import { buildJudgments, chunkToCanvasRange, listPracticeSections } from './practiceController'
import { usePracticeSession } from './usePracticeSession'

const STAFF_HEIGHT = 300
const MIN_STAFF_WIDTH = 480

export interface PracticeViewProps {
  readonly runtime: JamRuntime
  readonly levelId?: string
  readonly onSelectLevel: (levelId: string) => void
}

// Track an element's content width so the staff canvas fills its panel
function useElementWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(960)
  useEffect(() => {
    const el = ref.current
    if (!el) {
      return undefined
    }
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(MIN_STAFF_WIDTH, Math.floor(entry.contentRect.width)))
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])
  return [ref, width]
}

// Sheet Music practice workspace: level picker, grand staff, adaptive mastery controls
export function PracticeView({ runtime, levelId, onSelectLevel }: PracticeViewProps) {
  const level = useMemo(() => (levelId ? (getLevelById(levelId) ?? null) : null), [levelId])
  const session = usePracticeSession(runtime, level)
  const { controller, snapshot, pressedMidi } = session
  const [staffRef, staffWidth] = useElementWidth()

  const sections = useMemo(() => (controller ? listPracticeSections(controller.chart) : []), [controller])
  const section = snapshot && controller ? controller.getCurrentSection() : undefined
  const stream = section ? findPlayerStream({ section }) : undefined
  const judgments = useMemo(
    () => (snapshot ? buildJudgments(snapshot, stream) : undefined),
    [snapshot, stream],
  )
  const chunk = useMemo(() => chunkToCanvasRange(snapshot?.chunk ?? null), [snapshot?.chunk])
  const getPlayheadBeat = useCallback(() => controller?.getPlayheadBeat() ?? null, [controller])

  return (
    <div className="practice-shell">
      <div className="practice-header">
        <LevelPicker levelId={levelId} onSelectLevel={onSelectLevel} />
        {level && (
          <span className="practice-level-title">
            {level.title}
            {level.difficulty ? <Badge>{level.difficulty}</Badge> : null}
          </span>
        )}
      </div>

      <div className="practice-staff" ref={staffRef}>
        {session.status === 'ready' && section && snapshot ? (
          <GrandStaffCanvas
            section={section}
            stream={stream}
            beatsPerMeasure={controller?.chart.beatsPerMeasure ?? 4}
            width={staffWidth}
            height={STAFF_HEIGHT}
            judgments={judgments}
            activeHand={snapshot.activeHand}
            chunk={chunk}
            pressedMidi={pressedMidi}
            getPlayheadBeat={getPlayheadBeat}
          />
        ) : (
          <div className="practice-empty" role="status">
            {session.status === 'loading' && 'Loading level…'}
            {session.status === 'error' && `Could not load level: ${session.error}`}
            {session.status === 'idle' &&
              (levelId
                ? `Level "${levelId}" is not loaded in this session. Pick a level or import a MusicXML file.`
                : 'Pick a level or import a MusicXML file to start practicing.')}
          </div>
        )}
      </div>

      {session.status === 'ready' && snapshot && (
        <PracticeControls
          snapshot={snapshot}
          settings={session.settings}
          sections={sections}
          playing={session.playing}
          octave={session.octave}
          lastOutcome={session.lastOutcome}
          onTogglePlay={session.togglePlay}
          onRestart={session.restart}
          onSettings={session.updateSettings}
          onShiftOctave={session.shiftOctave}
        />
      )}
    </div>
  )
}
