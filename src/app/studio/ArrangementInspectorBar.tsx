import { useMemo, useState } from 'react'
import { BOOTS_THE_CAT, type CrescendoIntensity } from '../../music-core'
import {
  KEY_TONICS,
  createChordBlock,
  formatSongKey,
  getAllChordTemplates,
  getDiatonicChordsForKey,
  type ChordBlock,
  type PhaseBlock,
  type SongClip,
  type SongKey,
} from '../../song'
import { Badge, Button, Input, Select, ToggleButton } from '../../ui'

export interface ActivePlacementInfo {
  readonly instrumentId: string
  readonly lane: 'sequencer' | 'controller'
  readonly placementId: string
  readonly clip: SongClip
  readonly startMeasure: number
  readonly lengthMeasures: number
}

interface ArrangementInspectorBarProps {
  readonly totalMeasures: number
  readonly songKey?: SongKey
  readonly measurePx: number
  readonly canZoomOut: boolean
  readonly canZoomIn: boolean
  readonly activePhase: PhaseBlock | null
  readonly activeChord: ChordBlock | null
  readonly activePlacement: ActivePlacementInfo | null
  readonly armedClip: SongClip | null
  readonly onZoomOut: () => void
  readonly onZoomIn: () => void
  readonly onClearArmedClip: () => void
  readonly onUpdatePhase: (phaseId: string, patch: Partial<PhaseBlock>) => void
  readonly onDeletePhase: (phaseId: string) => void
  readonly onUpdateChord: (chordId: string, updater: (c: ChordBlock) => ChordBlock) => void
  readonly onDeleteChord: (chordId: string) => void
  readonly onMoveResizePlacement: (params: {
    readonly startMeasure: number
    readonly lengthMeasures: number
  }) => void
  readonly onDuplicatePlacement: () => void
  readonly onDeletePlacement: () => void
}

// Contextual inspector bar for Phases, Chords, and selected Clip placements, plus timeline zoom
export function ArrangementInspectorBar({
  totalMeasures,
  songKey,
  measurePx,
  canZoomOut,
  canZoomIn,
  activePhase,
  activeChord,
  activePlacement,
  armedClip,
  onZoomOut,
  onZoomIn,
  onClearArmedClip,
  onUpdatePhase,
  onDeletePhase,
  onUpdateChord,
  onDeleteChord,
  onMoveResizePlacement,
  onDuplicatePlacement,
  onDeletePlacement,
}: ArrangementInspectorBarProps) {
  const [showAllChords, setShowAllChords] = useState(false)

  // Compute key-filtered diatonic chords and full chromatic catalog
  const keyChords = useMemo(
    () => (songKey ? getDiatonicChordsForKey(songKey) : []),
    [songKey],
  )
  const keyTriads = useMemo(
    () => keyChords.filter((item) => item.category === 'triad'),
    [keyChords],
  )
  const keySevenths = useMemo(
    () => keyChords.filter((item) => item.category === 'seventh'),
    [keyChords],
  )
  const allChords = useMemo(() => getAllChordTemplates(), [])

  const isFilteredByKey = Boolean(songKey) && !showAllChords
  const activeChordInFilteredList =
    !activeChord ||
    !isFilteredByKey ||
    keyChords.some((item) => item.template.symbol === activeChord.symbol)
  const activeChordInAllList =
    !activeChord ||
    allChords.some((item) => item.symbol === activeChord.symbol)
  return (
    <div className="studio-inspector-bar">
      <div className="studio-inspector-main">
        {/* Idle state: show armed clip tap-to-place banner or usage hint */}
        {!activePhase && !activeChord && !activePlacement && (
          armedClip ? (
            <>
              <Badge tone="accent">PLACE</Badge>
              <span className="studio-inspector-hint">
                Tap a highlighted lane to place <strong>{armedClip.name}</strong>
              </span>
              <Button size="xs" variant="ghost" onClick={onClearArmedClip}>
                Done
              </Button>
            </>
          ) : (
            <span className="studio-inspector-hint">
              Tap a Clip, Phase, or Chord to edit · Drag blocks to move or edges to resize
            </span>
          )
        )}

        {/* Selected Clip placement controls (touch-accessible alternative to edge dragging) */}
        {!activePhase && !activeChord && activePlacement && (
          <>
            <Badge tone="info">CLIP</Badge>
            <span className="studio-inspector-name">
              {activePlacement.clip.name}{' '}
              <span className="studio-muted">
                Bar {activePlacement.startMeasure + 1} · {activePlacement.lengthMeasures}m
              </span>
            </span>
            <Button
              size="xs"
              disabled={activePlacement.startMeasure <= 0}
              onClick={() =>
                onMoveResizePlacement({
                  startMeasure: Math.max(0, activePlacement.startMeasure - 1),
                  lengthMeasures: activePlacement.lengthMeasures,
                })
              }
            >
              ← Bar
            </Button>
            <Button
              size="xs"
              disabled={
                activePlacement.startMeasure + activePlacement.lengthMeasures >= totalMeasures
              }
              onClick={() =>
                onMoveResizePlacement({
                  startMeasure: Math.min(
                    totalMeasures - activePlacement.lengthMeasures,
                    activePlacement.startMeasure + 1,
                  ),
                  lengthMeasures: activePlacement.lengthMeasures,
                })
              }
            >
              Bar →
            </Button>
            <Button
              size="xs"
              disabled={activePlacement.lengthMeasures <= 1}
              onClick={() =>
                onMoveResizePlacement({
                  startMeasure: activePlacement.startMeasure,
                  lengthMeasures: Math.max(1, activePlacement.lengthMeasures - 1),
                })
              }
            >
              -1m
            </Button>
            <Button
              size="xs"
              disabled={
                activePlacement.startMeasure + activePlacement.lengthMeasures >= totalMeasures
              }
              onClick={() =>
                onMoveResizePlacement({
                  startMeasure: activePlacement.startMeasure,
                  lengthMeasures: Math.min(
                    totalMeasures - activePlacement.startMeasure,
                    activePlacement.lengthMeasures + 1,
                  ),
                })
              }
            >
              +1m
            </Button>
            <Button
              size="xs"
              disabled={
                activePlacement.startMeasure + activePlacement.lengthMeasures >= totalMeasures
              }
              onClick={onDuplicatePlacement}
            >
              Duplicate
            </Button>
            <Button size="xs" variant="danger" onClick={onDeletePlacement}>
              Delete
            </Button>
          </>
        )}

        {/* Selected Phase block controls */}
        {activePhase && (
          <>
            <Badge tone="info">PHASE</Badge>
            <Input
              type="text"
              size="sm"
              value={activePhase.title}
              onChange={(e) => onUpdatePhase(activePhase.id, { title: e.target.value })}
            />
            <Select
              size="sm"
              value={activePhase.kind}
              onChange={(e) => {
                const kind =
                  e.target.value === 'call-response' ? 'call-response' : 'platformer'
                onUpdatePhase(activePhase.id, {
                  kind,
                  boss: kind === 'call-response' ? BOOTS_THE_CAT : undefined,
                })
              }}
            >
              <option value="platformer">Platformer</option>
              <option value="call-response">Call &amp; Response (Boss)</option>
            </Select>
            <Select
              size="sm"
              value={activePhase.intensity}
              onChange={(e) =>
                onUpdatePhase(activePhase.id, {
                  intensity: Number(e.target.value) as CrescendoIntensity,
                })
              }
            >
              <option value={0}>Intensity 0</option>
              <option value={1}>Intensity 1</option>
              <option value={2}>Intensity 2</option>
              <option value={3}>Intensity 3</option>
            </Select>
            <Button
              size="xs"
              onClick={() =>
                onUpdatePhase(activePhase.id, {
                  startMeasure: Math.max(0, activePhase.startMeasure - 1),
                })
              }
            >
              ← Bar
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdatePhase(activePhase.id, {
                  startMeasure: Math.min(totalMeasures - 1, activePhase.startMeasure + 1),
                })
              }
            >
              Bar →
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdatePhase(activePhase.id, {
                  lengthMeasures: Math.max(1, activePhase.lengthMeasures - 1),
                })
              }
            >
              -1m
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdatePhase(activePhase.id, {
                  lengthMeasures: Math.min(
                    totalMeasures - activePhase.startMeasure,
                    activePhase.lengthMeasures + 1,
                  ),
                })
              }
            >
              +1m
            </Button>
            <Button size="xs" variant="danger" onClick={() => onDeletePhase(activePhase.id)}>
              Delete
            </Button>
          </>
        )}

        {/* Selected Chord block controls */}
        {!activePhase && activeChord && (
          <>
            <Badge tone="info">CHORD</Badge>
            <Select
              size="sm"
              aria-label="Chord symbol"
              value={activeChord.symbol}
              onChange={(e) => {
                const template = createChordBlock({
                  id: activeChord.id,
                  symbol: e.target.value,
                  startMeasure: activeChord.startMeasure,
                  lengthMeasures: activeChord.lengthMeasures,
                })
                onUpdateChord(activeChord.id, () => template)
              }}
            >
              {isFilteredByKey && songKey ? (
                <>
                  {!activeChordInFilteredList && (
                    <optgroup label="Current (out of key)">
                      <option value={activeChord.symbol}>{activeChord.symbol}</option>
                    </optgroup>
                  )}
                  <optgroup label={`Triads in ${formatSongKey(songKey)}`}>
                    {keyTriads.map((item) => (
                      <option key={item.template.symbol} value={item.template.symbol}>
                        {item.template.symbol} ({item.roman})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={`7ths in ${formatSongKey(songKey)}`}>
                    {keySevenths.map((item) => (
                      <option key={item.template.symbol} value={item.template.symbol}>
                        {item.template.symbol} ({item.roman})
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                <>
                  {!activeChordInAllList && (
                    <optgroup label="Current">
                      <option value={activeChord.symbol}>{activeChord.symbol}</option>
                    </optgroup>
                  )}
                  {KEY_TONICS.map((tonic) => (
                    <optgroup key={tonic} label={tonic}>
                      {allChords
                        .filter((ch) => ch.symbol.startsWith(tonic) && (tonic.length === 2 || !/[#b]/.test(ch.symbol[1] ?? '')))
                        .map((ch) => (
                          <option key={ch.symbol} value={ch.symbol}>
                            {ch.symbol}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </>
              )}
            </Select>
            {songKey && (
              <ToggleButton
                size="xs"
                active={showAllChords}
                title={
                  showAllChords
                    ? `Filter chords to ${formatSongKey(songKey)}`
                    : 'Show all chords (outside song key)'
                }
                onClick={() => setShowAllChords((prev) => !prev)}
              >
                {showAllChords ? 'All Chords' : formatSongKey(songKey)}
              </ToggleButton>
            )}
            <Button
              size="xs"
              onClick={() =>
                onUpdateChord(activeChord.id, (c) => ({
                  ...c,
                  startMeasure: Math.max(0, c.startMeasure - 1),
                }))
              }
            >
              ← Bar
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdateChord(activeChord.id, (c) => ({
                  ...c,
                  startMeasure: Math.min(totalMeasures - 1, c.startMeasure + 1),
                }))
              }
            >
              Bar →
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdateChord(activeChord.id, (c) => ({
                  ...c,
                  lengthMeasures: Math.max(1, c.lengthMeasures - 1),
                }))
              }
            >
              -1m
            </Button>
            <Button
              size="xs"
              onClick={() =>
                onUpdateChord(activeChord.id, (c) => ({
                  ...c,
                  lengthMeasures: Math.min(
                    totalMeasures - c.startMeasure,
                    c.lengthMeasures + 1,
                  ),
                }))
              }
            >
              +1m
            </Button>
            <Button size="xs" variant="danger" onClick={() => onDeleteChord(activeChord.id)}>
              Delete
            </Button>
          </>
        )}
      </div>

      {/* Timeline horizontal zoom controls */}
      <div className="studio-inspector-zoom" aria-label="Timeline zoom">
        <span className="studio-muted">Zoom</span>
        <Button
          size="xs"
          iconOnly
          title="Zoom out timeline"
          disabled={!canZoomOut}
          onClick={onZoomOut}
        >
          −
        </Button>
        <span className="studio-muted">{Math.round((measurePx / 64) * 100)}%</span>
        <Button
          size="xs"
          iconOnly
          title="Zoom in timeline"
          disabled={!canZoomIn}
          onClick={onZoomIn}
        >
          +
        </Button>
      </div>
    </div>
  )
}
