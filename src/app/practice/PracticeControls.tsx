import type { SheetMusicAttemptOutcome, SheetMusicSnapshot } from '../../game/sheetMusic'
import { DIFFICULTY_MODES, type DifficultyMode, type SongSection } from '../../music-core'
import { Badge, Button, SegmentedControl, Select, Slider, ToggleButton } from '../../ui'
import { currentHitStreak, type PracticeSettings } from './practiceController'

type HandChoice = 'auto' | 'left' | 'right' | 'both'

const HAND_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both' },
] as const

const TRANSITION_LABELS: Readonly<Record<SheetMusicAttemptOutcome['transition'], string>> = {
  retry: 'Try again',
  chunking: 'Breaking into phrases',
  'next-chunk': 'Next phrase',
  'weave-back': 'Back to the full passage',
  'next-step': 'Next step',
  'next-section': 'Next section',
  complete: 'Piece complete',
}

export interface PracticeControlsProps {
  readonly snapshot: SheetMusicSnapshot
  readonly settings: PracticeSettings
  readonly sections: readonly SongSection[]
  readonly playing: boolean
  readonly octave: number
  readonly lastOutcome: SheetMusicAttemptOutcome | null
  readonly onTogglePlay: () => void
  readonly onRestart: (sectionIndex?: number) => void
  readonly onSettings: (patch: Partial<PracticeSettings>) => void
  readonly onShiftOctave: (delta: number) => void
}

export function formatOutcome(outcome: SheetMusicAttemptOutcome): string {
  const pct = Math.round(outcome.accuracy * 100)
  const verdict = outcome.passed ? 'Passed' : 'Not yet'
  return `${verdict} · ${pct}% (${outcome.hits}/${outcome.total}) · ${TRANSITION_LABELS[outcome.transition]}`
}

// Transport, adaptive mastery, tempo, and readout controls built from shared UI primitives
export function PracticeControls({
  snapshot,
  settings,
  sections,
  playing,
  octave,
  lastOutcome,
  onTogglePlay,
  onRestart,
  onSettings,
  onShiftOctave,
}: PracticeControlsProps) {
  const handValue: HandChoice = settings.handLock ?? 'auto'
  const tempoPct = Math.round(snapshot.tempoScale * 100)
  const sliderValue = Math.round(settings.tempoOverrideBpm ?? snapshot.effectiveBpm)
  const accuracyPct = Math.round(snapshot.accuracy * 100)
  const requiredPct = Math.round(snapshot.requiredAccuracy * 100)

  return (
    <div className="practice-controls">
      <div className="practice-row">
        <Button variant={playing ? 'active' : 'primary'} onClick={onTogglePlay}>
          {playing ? '■ Pause' : snapshot.complete ? '↻ Play Again' : '▶ Play'}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            onRestart()
          }}
        >
          Restart
        </Button>
        <Select
          aria-label="Section"
          value={snapshot.sectionIndex}
          onChange={(event) => {
            onRestart(Number(event.target.value))
          }}
        >
          {sections.map((section) => (
            <option key={section.id} value={section.index}>
              {section.title}
            </option>
          ))}
        </Select>
        <Badge tone="accent">{snapshot.stepLabel}</Badge>
        <Badge tone="info">
          Step {snapshot.stepIndex + 1}/{snapshot.totalSteps}
        </Badge>
        {snapshot.chunk && (
          <Badge tone="warn">
            Phrase {snapshot.chunk.chunkIndex + 1}/{snapshot.chunk.totalChunks} · m
            {snapshot.chunk.startMeasure + 1}–{snapshot.chunk.startMeasure + snapshot.chunk.lengthMeasures}
          </Badge>
        )}
        <Badge>Attempt {snapshot.attemptNumber}</Badge>
      </div>

      <div className="practice-row">
        <SegmentedControl
          ariaLabel="Hand lock"
          value={handValue}
          options={HAND_OPTIONS}
          onChange={(value) => {
            onSettings({ handLock: value === 'auto' ? null : value })
          }}
        />
        <SegmentedControl
          ariaLabel="Difficulty mode"
          value={settings.difficulty}
          options={DIFFICULTY_MODES.map((mode) => ({
            value: mode.id,
            label: mode.label,
            title: mode.description,
          }))}
          onChange={(value: DifficultyMode) => {
            onSettings({ difficulty: value, adaptiveEnabled: value === 'learn' })
          }}
        />
        <ToggleButton
          active={settings.metronome}
          onClick={() => {
            onSettings({ metronome: !settings.metronome })
          }}
        >
          Metronome
        </ToggleButton>
        <ToggleButton
          active={settings.guideNotes}
          onClick={() => {
            onSettings({ guideNotes: !settings.guideNotes })
          }}
        >
          Guide Notes
        </ToggleButton>
      </div>

      <div className="practice-row">
        <ToggleButton
          active={settings.tempoOverrideBpm === null}
          onClick={() => {
            onSettings({ tempoOverrideBpm: null })
          }}
        >
          Auto Tempo
        </ToggleButton>
        <Slider
          aria-label="Tempo override (BPM)"
          min={30}
          max={Math.max(200, Math.round(snapshot.targetBpm * 1.5))}
          step={1}
          value={sliderValue}
          onChange={(event) => {
            onSettings({ tempoOverrideBpm: Number(event.target.value) })
          }}
        />
        <Badge size="md" tone={snapshot.effectiveBpm < snapshot.targetBpm ? 'warn' : 'success'}>
          {Math.round(snapshot.effectiveBpm)} / {Math.round(snapshot.targetBpm)} BPM
          {settings.tempoOverrideBpm === null && snapshot.tempoScale < 1 ? ` (${tempoPct}%)` : ''}
        </Badge>
        <Badge size="md" tone={accuracyPct >= requiredPct ? 'success' : 'neutral'}>
          Accuracy {accuracyPct}% (need {requiredPct}%)
        </Badge>
        <Badge size="md">Streak {currentHitStreak(snapshot)}</Badge>
        {snapshot.extraNotes > 0 && <Badge tone="danger">Stray notes {snapshot.extraNotes}</Badge>}
      </div>

      <div className="practice-row">
        <span className="practice-hint">
          Keys: A–; row = white keys, W/E/T/Y/U/O/P = black · Z / X octave · Space play/pause
        </span>
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          aria-label="Octave down"
          onClick={() => {
            onShiftOctave(-1)
          }}
        >
          −
        </Button>
        <Badge>Octave C{octave}</Badge>
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          aria-label="Octave up"
          onClick={() => {
            onShiftOctave(1)
          }}
        >
          +
        </Button>
      </div>

      {lastOutcome && (
        <div className="practice-outcome" role="status" aria-live="polite">
          <Badge size="md" tone={lastOutcome.passed ? 'success' : 'warn'}>
            {formatOutcome(lastOutcome)}
          </Badge>
        </div>
      )}
    </div>
  )
}
