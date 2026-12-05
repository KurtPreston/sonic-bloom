import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { BOOTS_THE_CAT, type CrescendoIntensity } from '../../music-core'
import {
  CHORD_PALETTE,
  createChordBlock,
  type AuditionClipTarget,
  type ChordBlock,
  type ClipPlacement,
  type ControllerPlacement,
  type PhaseBlock,
  type SongClip,
  type SongProject,
} from '../../song'
import {
  InstrumentLaneRow,
  MEASURE_PX,
  type DragPreview,
  type PlacementGesture,
} from './InstrumentLaneRow'

type BlockGesture =
  | (PlacementGesture & { readonly kind: 'placement' })
  | {
      readonly kind: 'phase' | 'chord'
      readonly id: string
      readonly mode: 'move' | 'resize-left' | 'resize-right'
      readonly originClientX: number
      readonly origStart: number
      readonly origLength: number
      readonly currentStart: number
      readonly currentLength: number
    }

interface ArrangementViewProps {
  readonly project: SongProject
  readonly readOnly: boolean
  readonly armedClipId: string | null
  readonly draggingClipId: string | null
  readonly selectedClipTarget: AuditionClipTarget | null
  readonly clearSelectionTick: number
  readonly playheadMeasure: number | null
  readonly onSelectClipTarget: (target: AuditionClipTarget | null) => void
  readonly onSeekMeasure: (measure: number) => void
  readonly onChangeProject: (next: SongProject) => void
}

// Arrangement View: Phase lane, Chord lane, and per-instrument Sequencer + Controller lanes
export function ArrangementView({
  project,
  readOnly,
  armedClipId,
  draggingClipId,
  selectedClipTarget,
  clearSelectionTick,
  playheadMeasure,
  onSelectClipTarget,
  onSeekMeasure,
  onChangeProject,
}: ArrangementViewProps) {
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null)
  const [selectedChordId, setSelectedChordId] = useState<string | null>(null)
  const [selectedPlacement, setSelectedPlacement] = useState<{
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
  } | null>(null)
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null)
  const [activeGesture, setActiveGesture] = useState<BlockGesture | null>(null)
  const gestureRef = useRef<BlockGesture | null>(null)
  gestureRef.current = activeGesture
  const suppressBgClickRef = useRef(false)

  // Clear drag preview whenever library drag ends
  useEffect(() => {
    if (!draggingClipId) {
      setDragPreview(null)
    }
  }, [draggingClipId])

  // Clear local selection whenever StudioView signals Esc / song switch / close
  useEffect(() => {
    setSelectedPhaseId(null)
    setSelectedChordId(null)
    setSelectedPlacement(null)
  }, [clearSelectionTick])

  const clearSelection = () => {
    setSelectedPhaseId(null)
    setSelectedChordId(null)
    setSelectedPlacement(null)
    onSelectClipTarget(null)
  }

  // Ignore synthetic background clicks immediately following a block pointer gesture
  const handleBackgroundClick = () => {
    if (suppressBgClickRef.current) {
      suppressBgClickRef.current = false
      return
    }
    clearSelection()
  }

  const clipById = new Map<string, SongClip>(project.clips.map((c) => [c.id, c]))
  const timelineWidth = project.totalMeasures * MEASURE_PX

  // Check whether a clip kind can be placed onto a given instrument lane
  const isClipCompatible = ({
    instrumentId,
    lane,
    clipId,
  }: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly clipId: string
  }): boolean => {
    const clip = clipById.get(clipId)
    const inst = project.instruments.find((i) => i.id === instrumentId)
    if (!clip || !inst) {
      return false
    }
    if (lane === 'controller') {
      return clip.kind === 'controller'
    } else if (clip.kind === 'controller') {
      return false
    } else if (inst.kind === 'drums') {
      return clip.kind === 'drum-grid'
    }
    return clip.kind !== 'drum-grid'
  }

  // Commit a placement's exact startMeasure/lengthMeasures (loops clip without changing clip.lengthMeasures)
  const commitPlacementRange = ({
    instrumentId,
    lane,
    placementId,
    clipId,
    startMeasure,
    lengthMeasures,
  }: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
    readonly clipId: string
    readonly startMeasure: number
    readonly lengthMeasures: number
  }) => {
    onChangeProject({
      ...project,
      tracks: project.tracks.map((track) => {
        if (track.instrumentId !== instrumentId) {
          return track
        }
        const updateList = <T extends { id: string; startMeasure: number; lengthMeasures: number }>(
          list: readonly T[],
        ): T[] =>
          list.map((p) =>
            p.id === placementId ? { ...p, startMeasure, lengthMeasures } : p,
          )
        return lane === 'controller'
          ? { ...track, controllerClips: updateList(track.controllerClips) }
          : { ...track, sequencerClips: updateList(track.sequencerClips) }
      }),
    })
    onSelectClipTarget({
      clipId,
      placementId,
      instrumentId,
      startMeasure,
      lengthMeasures,
    })
  }

  // Track pointer move/up globally while moving or resizing a placed clip
  useEffect(() => {
    if (!activeGesture) {
      return
    }
    const handlePointerMove = (event: PointerEvent) => {
      const current = gestureRef.current
      if (!current) {
        return
      }
      const deltaMeasures = Math.round((event.clientX - current.originClientX) / MEASURE_PX)
      let nextStart = current.origStart
      let nextLength = current.origLength

      if (current.mode === 'move') {
        nextStart = Math.max(
          0,
          Math.min(project.totalMeasures - current.origLength, current.origStart + deltaMeasures),
        )
      } else if (current.mode === 'resize-right') {
        nextLength = Math.max(
          1,
          Math.min(project.totalMeasures - current.origStart, current.origLength + deltaMeasures),
        )
      } else {
        const origEnd = current.origStart + current.origLength
        nextStart = Math.max(0, Math.min(origEnd - 1, current.origStart + deltaMeasures))
        nextLength = origEnd - nextStart
      }

      if (nextStart !== current.currentStart || nextLength !== current.currentLength) {
        setActiveGesture({
          ...current,
          currentStart: nextStart,
          currentLength: nextLength,
        })
      }
    }

    const handlePointerUp = () => {
      const current = gestureRef.current
      setActiveGesture(null)
      if (!current) {
        return
      }
      // Prevent trailing click on ancestor container from clearing the just-selected block
      suppressBgClickRef.current = true
      requestAnimationFrame(() => {
        suppressBgClickRef.current = false
      })
      if (
        current.currentStart !== current.origStart ||
        current.currentLength !== current.origLength
      ) {
        if (current.kind === 'placement') {
          commitPlacementRange({
            instrumentId: current.instrumentId,
            lane: current.lane,
            placementId: current.placementId,
            clipId: current.clipId,
            startMeasure: current.currentStart,
            lengthMeasures: current.currentLength,
          })
        } else if (current.kind === 'phase') {
          updatePhase(current.id, {
            startMeasure: current.currentStart,
            lengthMeasures: current.currentLength,
          })
        } else {
          updateChord(current.id, (c) => ({
            ...c,
            startMeasure: current.currentStart,
            lengthMeasures: current.currentLength,
          }))
        }
      }
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  })

  // Start a move or left/right edge-resize gesture on a placed clip
  const handleStartGesture = ({
    event,
    instrumentId,
    lane,
    placement,
    mode,
  }: {
    readonly event: ReactPointerEvent
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placement: {
      readonly id: string
      readonly clipId: string
      readonly startMeasure: number
      readonly lengthMeasures: number
    }
    readonly mode: 'move' | 'resize-left' | 'resize-right'
  }) => {
    if (readOnly) {
      return
    }
    setSelectedPhaseId(null)
    setSelectedChordId(null)
    setSelectedPlacement({ instrumentId, lane, placementId: placement.id })
    setActiveGesture({
      kind: 'placement',
      instrumentId,
      lane,
      placementId: placement.id,
      clipId: placement.clipId,
      mode,
      originClientX: event.clientX,
      origStart: placement.startMeasure,
      origLength: placement.lengthMeasures,
      currentStart: placement.startMeasure,
      currentLength: placement.lengthMeasures,
    })
  }

  // Start a move or left/right edge-resize gesture on a Phase or Chord block
  const handleStartGlobalGesture = ({
    event,
    kind,
    block,
    mode,
  }: {
    readonly event: ReactPointerEvent
    readonly kind: 'phase' | 'chord'
    readonly block: {
      readonly id: string
      readonly startMeasure: number
      readonly lengthMeasures: number
    }
    readonly mode: 'move' | 'resize-left' | 'resize-right'
  }) => {
    if (readOnly) {
      return
    }
    if (kind === 'phase') {
      setSelectedPhaseId(block.id)
      setSelectedChordId(null)
    } else {
      setSelectedChordId(block.id)
      setSelectedPhaseId(null)
    }
    setSelectedPlacement(null)
    onSelectClipTarget(null)
    setActiveGesture({
      kind,
      id: block.id,
      mode,
      originClientX: event.clientX,
      origStart: block.startMeasure,
      origLength: block.lengthMeasures,
      currentStart: block.startMeasure,
      currentLength: block.lengthMeasures,
    })
  }

  // Place a clip onto an instrument's sequencer or controller lane at a given measure
  const placeClipAt = ({
    instrumentId,
    lane,
    clipId,
    startMeasure,
  }: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly clipId: string
    readonly startMeasure: number
  }) => {
    if (readOnly) {
      return
    }
    const clip = clipById.get(clipId)
    const inst = project.instruments.find((i) => i.id === instrumentId)
    if (!clip || !inst) {
      return
    }
    if (lane === 'controller' && clip.kind !== 'controller') {
      return
    } else if (lane === 'sequencer' && clip.kind === 'controller') {
      return
    } else if (lane === 'sequencer' && inst.kind === 'drums' && clip.kind !== 'drum-grid') {
      return
    } else if (lane === 'sequencer' && inst.kind === 'synth' && clip.kind === 'drum-grid') {
      return
    }

    const clampedStart = Math.max(0, Math.min(project.totalMeasures - 1, startMeasure))
    const defaultLength = Math.min(
      Math.max(1, clip.lengthMeasures),
      project.totalMeasures - clampedStart,
    )
    const placementId = `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

    onChangeProject({
      ...project,
      tracks: project.tracks.map((track) => {
        if (track.instrumentId !== instrumentId) {
          return track
        }
        if (lane === 'controller') {
          const next: ControllerPlacement = {
            id: placementId,
            clipId: clip.id,
            startMeasure: clampedStart,
            lengthMeasures: defaultLength,
          }
          return { ...track, controllerClips: [...track.controllerClips, next] }
        }
        const next: ClipPlacement = {
          id: placementId,
          clipId: clip.id,
          startMeasure: clampedStart,
          lengthMeasures: defaultLength,
        }
        return { ...track, sequencerClips: [...track.sequencerClips, next] }
      }),
    })
    setSelectedPlacement({ instrumentId, lane, placementId })
    onSelectClipTarget({
      clipId: clip.id,
      placementId,
      instrumentId,
      startMeasure: clampedStart,
      lengthMeasures: defaultLength,
    })
  }

  // Delete an existing clip placement
  const removePlacement = ({
    instrumentId,
    lane,
    placementId,
  }: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
  }) => {
    onChangeProject({
      ...project,
      tracks: project.tracks.map((track) => {
        if (track.instrumentId !== instrumentId) {
          return track
        }
        return lane === 'controller'
          ? {
              ...track,
              controllerClips: track.controllerClips.filter((p) => p.id !== placementId),
            }
          : {
              ...track,
              sequencerClips: track.sequencerClips.filter((p) => p.id !== placementId),
            }
      }),
    })
    setSelectedPlacement(null)
    onSelectClipTarget(null)
  }

  // Phase lane helpers
  const addPhase = () => {
    const endMeasure = project.phaseLane.reduce(
      (max, p) => Math.max(max, p.startMeasure + p.lengthMeasures),
      0,
    )
    const startMeasure = Math.min(endMeasure, Math.max(0, project.totalMeasures - 2))
    const lengthMeasures = Math.max(1, Math.min(4, project.totalMeasures - startMeasure))
    const nextPhase: PhaseBlock = {
      id: `phase-${Date.now().toString(36)}`,
      startMeasure,
      lengthMeasures,
      title: `Phase ${project.phaseLane.length + 1}`,
      kind: 'platformer',
      intensity: 2,
      passThreshold: 0.7,
    }
    onChangeProject({
      ...project,
      phaseLane: [...project.phaseLane, nextPhase],
    })
    setSelectedPhaseId(nextPhase.id)
  }

  const updatePhase = (phaseId: string, patch: Partial<PhaseBlock>) => {
    onChangeProject({
      ...project,
      phaseLane: project.phaseLane.map((phase) =>
        phase.id === phaseId ? { ...phase, ...patch } : phase,
      ),
    })
  }

  const deletePhase = (phaseId: string) => {
    onChangeProject({
      ...project,
      phaseLane: project.phaseLane.filter((phase) => phase.id !== phaseId),
    })
    setSelectedPhaseId(null)
  }

  // Chord lane helpers
  const addChordAt = (startMeasure: number) => {
    const nextChord = createChordBlock({
      id: `ch-${Date.now().toString(36)}`,
      symbol: 'Am',
      startMeasure,
      lengthMeasures: Math.min(2, project.totalMeasures - startMeasure),
    })
    onChangeProject({
      ...project,
      chordLane: [...project.chordLane, nextChord],
    })
    setSelectedChordId(nextChord.id)
  }

  const updateChord = (chordId: string, updater: (c: ChordBlock) => ChordBlock) => {
    onChangeProject({
      ...project,
      chordLane: project.chordLane.map((c) => (c.id === chordId ? updater(c) : c)),
    })
  }

  const deleteChord = (chordId: string) => {
    onChangeProject({
      ...project,
      chordLane: project.chordLane.filter((c) => c.id !== chordId),
    })
    setSelectedChordId(null)
  }

  const handleLaneDragOver = ({
    event,
    instrumentId,
    lane,
  }: {
    readonly event: DragEvent<HTMLDivElement>
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
  }) => {
    if (readOnly) {
      return
    }
    const clipId = draggingClipId ?? armedClipId
    if (!clipId || !isClipCompatible({ instrumentId, lane, clipId })) {
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    const clip = clipById.get(clipId)
    if (!clip) {
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const startMeasure = Math.max(
      0,
      Math.min(project.totalMeasures - 1, Math.floor((event.clientX - rect.left) / MEASURE_PX)),
    )
    const lengthMeasures = Math.min(
      Math.max(1, clip.lengthMeasures),
      project.totalMeasures - startMeasure,
    )
    setDragPreview((prev) =>
      prev &&
      prev.instrumentId === instrumentId &&
      prev.lane === lane &&
      prev.clipId === clipId &&
      prev.startMeasure === startMeasure &&
      prev.lengthMeasures === lengthMeasures
        ? prev
        : { instrumentId, lane, clipId, startMeasure, lengthMeasures },
    )
  }

  const handleLaneDrop = ({
    event,
    instrumentId,
    lane,
  }: {
    readonly event: DragEvent<HTMLDivElement>
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
  }) => {
    event.preventDefault()
    setDragPreview(null)
    const clipId = event.dataTransfer.getData('text/plain') || draggingClipId || armedClipId
    if (!clipId) {
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const measure = Math.floor((event.clientX - rect.left) / MEASURE_PX)
    placeClipAt({ instrumentId, lane, clipId, startMeasure: measure })
  }

  const activePhase = project.phaseLane.find((p) => p.id === selectedPhaseId) ?? null
  const activeChord = project.chordLane.find((c) => c.id === selectedChordId) ?? null

  return (
    <div className="studio-arrangement">
      {/* Always-mounted inspector bar prevents layout shift when selecting Phases or Chords */}
      {!readOnly && (
        <div className="studio-inspector-bar">
          {!activePhase && !activeChord && (
            <span className="studio-inspector-hint">
              Click a Phase or Chord to edit · Drag blocks to move or edges to resize
            </span>
          )}
          {activePhase && (
            <>
              <span className="studio-badge">PHASE</span>
              <input
                type="text"
                className="studio-input"
                value={activePhase.title}
                onChange={(e) => updatePhase(activePhase.id, { title: e.target.value })}
              />
              <select
                className="studio-select"
                value={activePhase.kind}
                onChange={(e) => {
                  const kind =
                    e.target.value === 'call-response' ? 'call-response' : 'platformer'
                  updatePhase(activePhase.id, {
                    kind,
                    boss: kind === 'call-response' ? BOOTS_THE_CAT : undefined,
                  })
                }}
              >
                <option value="platformer">Platformer</option>
                <option value="call-response">Call &amp; Response (Boss)</option>
              </select>
              <select
                className="studio-select"
                value={activePhase.intensity}
                onChange={(e) =>
                  updatePhase(activePhase.id, {
                    intensity: Number(e.target.value) as CrescendoIntensity,
                  })
                }
              >
                <option value={0}>Intensity 0</option>
                <option value={1}>Intensity 1</option>
                <option value={2}>Intensity 2</option>
                <option value={3}>Intensity 3</option>
              </select>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updatePhase(activePhase.id, {
                    startMeasure: Math.max(0, activePhase.startMeasure - 1),
                  })
                }
              >
                ← Bar
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updatePhase(activePhase.id, {
                    startMeasure: Math.min(
                      project.totalMeasures - 1,
                      activePhase.startMeasure + 1,
                    ),
                  })
                }
              >
                Bar →
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updatePhase(activePhase.id, {
                    lengthMeasures: Math.max(1, activePhase.lengthMeasures - 1),
                  })
                }
              >
                -1m
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updatePhase(activePhase.id, {
                    lengthMeasures: Math.min(
                      project.totalMeasures - activePhase.startMeasure,
                      activePhase.lengthMeasures + 1,
                    ),
                  })
                }
              >
                +1m
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => deletePhase(activePhase.id)}
              >
                Delete
              </button>
            </>
          )}

          {!activePhase && activeChord && (
            <>
              <span className="studio-badge">CHORD</span>
              <select
                className="studio-select"
                value={activeChord.symbol}
                onChange={(e) => {
                  const template = createChordBlock({
                    id: activeChord.id,
                    symbol: e.target.value,
                    startMeasure: activeChord.startMeasure,
                    lengthMeasures: activeChord.lengthMeasures,
                  })
                  updateChord(activeChord.id, () => template)
                }}
              >
                {CHORD_PALETTE.map((ch) => (
                  <option key={ch.symbol} value={ch.symbol}>
                    {ch.symbol}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updateChord(activeChord.id, (c) => ({
                    ...c,
                    startMeasure: Math.max(0, c.startMeasure - 1),
                  }))
                }
              >
                ← Bar
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updateChord(activeChord.id, (c) => ({
                    ...c,
                    startMeasure: Math.min(project.totalMeasures - 1, c.startMeasure + 1),
                  }))
                }
              >
                Bar →
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updateChord(activeChord.id, (c) => ({
                    ...c,
                    lengthMeasures: Math.max(1, c.lengthMeasures - 1),
                  }))
                }
              >
                -1m
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  updateChord(activeChord.id, (c) => ({
                    ...c,
                    lengthMeasures: Math.min(
                      project.totalMeasures - c.startMeasure,
                      c.lengthMeasures + 1,
                    ),
                  }))
                }
              >
                +1m
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => deleteChord(activeChord.id)}
              >
                Delete
              </button>
            </>
          )}
        </div>
      )}

      <div
        className="studio-timeline-scroll"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            handleBackgroundClick()
          }
        }}
      >
        <div
          className="studio-timeline"
          style={{ minWidth: timelineWidth + 190 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleBackgroundClick()
            }
          }}
        >
          {/* Measure Ruler (click any measure to reposition the playhead cursor) */}
          <div className="studio-lane-row studio-ruler-row">
            <div className="studio-lane-header" onClick={clearSelection}>
              <strong>Measures</strong>
            </div>
            <div
              className="studio-lane-grid studio-ruler-grid"
              style={{ width: timelineWidth }}
              onClick={(e) => {
                clearSelection()
                const rect = e.currentTarget.getBoundingClientRect()
                const m = Math.max(
                  0,
                  Math.min(
                    project.totalMeasures - 1,
                    Math.floor((e.clientX - rect.left) / MEASURE_PX),
                  ),
                )
                onSeekMeasure(m)
              }}
            >
              {Array.from({ length: project.totalMeasures }, (_, m) => (
                <div
                  key={m}
                  className="studio-ruler-cell"
                  style={{ left: m * MEASURE_PX, width: MEASURE_PX }}
                  title={`Jump playhead to measure ${m + 1}`}
                >
                  {m + 1}
                </div>
              ))}
              {playheadMeasure !== null && (
                <div
                  className="studio-playhead"
                  style={{ left: playheadMeasure * MEASURE_PX }}
                />
              )}
            </div>
          </div>

          {/* Global Phase Lane */}
          <div className="studio-lane-row">
            <div className="studio-lane-header">
              <span>Phases</span>
              {!readOnly && (
                <button type="button" className="btn btn-xs" onClick={addPhase}>
                  +
                </button>
              )}
            </div>
            <div
              className="studio-lane-grid"
              style={{ width: timelineWidth }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  handleBackgroundClick()
                }
              }}
            >
              {project.phaseLane.map((phase) => {
                const isGesturing =
                  activeGesture?.kind === 'phase' && activeGesture.id === phase.id
                const startMeasure = isGesturing
                  ? activeGesture.currentStart
                  : phase.startMeasure
                const lengthMeasures = isGesturing
                  ? activeGesture.currentLength
                  : phase.lengthMeasures

                return (
                  <div
                    key={phase.id}
                    className={`studio-block studio-phase-block ${
                      selectedPhaseId === phase.id ? 'selected' : ''
                    } ${phase.kind === 'call-response' ? 'boss' : ''} ${
                      isGesturing ? 'gesturing' : ''
                    }`}
                    style={{
                      left: startMeasure * MEASURE_PX + 1,
                      width: lengthMeasures * MEASURE_PX - 2,
                    }}
                    onPointerDown={(e) => {
                      if (readOnly || e.button !== 0) {
                        return
                      }
                      e.stopPropagation()
                      handleStartGlobalGesture({
                        event: e,
                        kind: 'phase',
                        block: phase,
                        mode: 'move',
                      })
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedPhaseId(phase.id)
                      setSelectedChordId(null)
                      setSelectedPlacement(null)
                      onSelectClipTarget(null)
                    }}
                  >
                    {!readOnly && (
                      <div
                        className="studio-resize-handle left"
                        title="Drag left edge to resize phase"
                        onPointerDown={(e) => {
                          if (e.button !== 0) {
                            return
                          }
                          e.stopPropagation()
                          handleStartGlobalGesture({
                            event: e,
                            kind: 'phase',
                            block: phase,
                            mode: 'resize-left',
                          })
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    <span className="studio-block-title">{phase.title}</span>
                    <span className="studio-block-sub">
                      {phase.kind === 'call-response' ? 'Boss Echo' : 'Platformer'}
                    </span>
                    {!readOnly && (
                      <div
                        className="studio-resize-handle right"
                        title="Drag right edge to resize phase"
                        onPointerDown={(e) => {
                          if (e.button !== 0) {
                            return
                          }
                          e.stopPropagation()
                          handleStartGlobalGesture({
                            event: e,
                            kind: 'phase',
                            block: phase,
                            mode: 'resize-right',
                          })
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Global Chord Lane */}
          <div className="studio-lane-row">
            <div className="studio-lane-header">
              <span>Chords</span>
              {!readOnly && (
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    const endM = project.chordLane.reduce(
                      (max, c) => Math.max(max, c.startMeasure + c.lengthMeasures),
                      0,
                    )
                    addChordAt(Math.min(endM, project.totalMeasures - 1))
                  }}
                >
                  +
                </button>
              )}
            </div>
            <div
              className="studio-lane-grid"
              style={{ width: timelineWidth }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  handleBackgroundClick()
                }
              }}
              onDoubleClick={(e) => {
                if (readOnly) {
                  return
                }
                const rect = e.currentTarget.getBoundingClientRect()
                const m = Math.floor((e.clientX - rect.left) / MEASURE_PX)
                addChordAt(Math.max(0, Math.min(project.totalMeasures - 1, m)))
              }}
            >
              {project.chordLane.map((chord) => {
                const isGesturing =
                  activeGesture?.kind === 'chord' && activeGesture.id === chord.id
                const startMeasure = isGesturing
                  ? activeGesture.currentStart
                  : chord.startMeasure
                const lengthMeasures = isGesturing
                  ? activeGesture.currentLength
                  : chord.lengthMeasures

                return (
                  <div
                    key={chord.id}
                    className={`studio-block studio-chord-block ${
                      selectedChordId === chord.id ? 'selected' : ''
                    } ${isGesturing ? 'gesturing' : ''}`}
                    style={{
                      left: startMeasure * MEASURE_PX + 1,
                      width: lengthMeasures * MEASURE_PX - 2,
                      background: `${chord.color}33`,
                      borderColor: chord.color,
                    }}
                    onPointerDown={(e) => {
                      if (readOnly || e.button !== 0) {
                        return
                      }
                      e.stopPropagation()
                      handleStartGlobalGesture({
                        event: e,
                        kind: 'chord',
                        block: chord,
                        mode: 'move',
                      })
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedChordId(chord.id)
                      setSelectedPhaseId(null)
                      setSelectedPlacement(null)
                      onSelectClipTarget(null)
                    }}
                  >
                    {!readOnly && (
                      <div
                        className="studio-resize-handle left"
                        title="Drag left edge to resize chord"
                        onPointerDown={(e) => {
                          if (e.button !== 0) {
                            return
                          }
                          e.stopPropagation()
                          handleStartGlobalGesture({
                            event: e,
                            kind: 'chord',
                            block: chord,
                            mode: 'resize-left',
                          })
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                    <span className="studio-block-title">{chord.symbol}</span>
                    {!readOnly && (
                      <div
                        className="studio-resize-handle right"
                        title="Drag right edge to resize chord"
                        onPointerDown={(e) => {
                          if (e.button !== 0) {
                            return
                          }
                          e.stopPropagation()
                          handleStartGlobalGesture({
                            event: e,
                            kind: 'chord',
                            block: chord,
                            mode: 'resize-right',
                          })
                        }}
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Per-Instrument Sequencer + Controller Lanes */}
          {project.instruments.map((inst) => {
            const track = project.tracks.find((t) => t.instrumentId === inst.id)
            return (
              <InstrumentLaneRow
                key={inst.id}
                instrument={inst}
                sequencerClips={track?.sequencerClips ?? []}
                controllerClips={track?.controllerClips ?? []}
                clipById={clipById}
                totalMeasures={project.totalMeasures}
                readOnly={readOnly}
                armedClipId={armedClipId}
                selectedPlacementId={selectedPlacement?.placementId ?? null}
                selectedClipTarget={selectedClipTarget}
                playheadMeasure={playheadMeasure}
                dragPreview={dragPreview}
                activeGesture={
                  activeGesture?.kind === 'placement' ? activeGesture : null
                }
                onClearSelection={handleBackgroundClick}
                onSelectPlacement={({ instrumentId, lane, placementId, target }) => {
                  setSelectedPhaseId(null)
                  setSelectedChordId(null)
                  setSelectedPlacement({ instrumentId, lane, placementId })
                  if (target) {
                    onSelectClipTarget(target)
                  }
                }}
                onLaneDragOver={handleLaneDragOver}
                onLaneDrop={handleLaneDrop}
                onPlaceArmedClip={({ instrumentId, lane, startMeasure }) => {
                  if (!armedClipId) {
                    return
                  }
                  placeClipAt({ instrumentId, lane, clipId: armedClipId, startMeasure })
                }}
                onStartGesture={handleStartGesture}
                onRemovePlacement={removePlacement}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
