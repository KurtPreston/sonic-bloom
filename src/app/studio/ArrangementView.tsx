import { useEffect, useState, type DragEvent } from 'react'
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

const MEASURE_PX = 64

interface ArrangementViewProps {
  readonly project: SongProject
  readonly readOnly: boolean
  readonly armedClipId: string | null
  readonly selectedClipTarget: AuditionClipTarget | null
  readonly clearSelectionTick: number
  readonly playheadMeasure: number | null
  readonly onSelectClipTarget: (target: AuditionClipTarget | null) => void
  readonly onChangeProject: (next: SongProject) => void
}

// Arrangement View: Phase lane, Chord lane, and per-instrument Sequencer + Controller lanes
export function ArrangementView({
  project,
  readOnly,
  armedClipId,
  selectedClipTarget,
  clearSelectionTick,
  playheadMeasure,
  onSelectClipTarget,
  onChangeProject,
}: ArrangementViewProps) {
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null)
  const [selectedChordId, setSelectedChordId] = useState<string | null>(null)
  const [selectedPlacement, setSelectedPlacement] = useState<{
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
  } | null>(null)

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

  const clipById = new Map<string, SongClip>(project.clips.map((c) => [c.id, c]))
  const timelineWidth = project.totalMeasures * MEASURE_PX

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

  // Move, resize (loop), or delete an existing clip placement
  const updatePlacement = ({
    instrumentId,
    lane,
    placementId,
    deltaStart = 0,
    deltaLength = 0,
    remove = false,
  }: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
    readonly deltaStart?: number
    readonly deltaLength?: number
    readonly remove?: boolean
  }) => {
    let updatedRange: { startMeasure: number; lengthMeasures: number; clipId: string } | null = null
    onChangeProject({
      ...project,
      tracks: project.tracks.map((track) => {
        if (track.instrumentId !== instrumentId) {
          return track
        }
        const editList = <
          T extends { id: string; clipId: string; startMeasure: number; lengthMeasures: number },
        >(
          list: readonly T[],
        ): T[] => {
          if (remove) {
            return list.filter((p) => p.id !== placementId)
          }
          return list.map((p) => {
            if (p.id !== placementId) {
              return p
            }
            const nextStart = Math.max(
              0,
              Math.min(project.totalMeasures - 1, p.startMeasure + deltaStart),
            )
            const nextLength = Math.max(
              1,
              Math.min(project.totalMeasures - nextStart, p.lengthMeasures + deltaLength),
            )
            updatedRange = {
              clipId: p.clipId,
              startMeasure: nextStart,
              lengthMeasures: nextLength,
            }
            return { ...p, startMeasure: nextStart, lengthMeasures: nextLength }
          })
        }

        return lane === 'controller'
          ? { ...track, controllerClips: editList(track.controllerClips) }
          : { ...track, sequencerClips: editList(track.sequencerClips) }
      }),
    })
    if (remove) {
      setSelectedPlacement(null)
      onSelectClipTarget(null)
    } else if (updatedRange) {
      const range = updatedRange as { startMeasure: number; lengthMeasures: number; clipId: string }
      onSelectClipTarget({
        clipId: range.clipId,
        placementId,
        instrumentId,
        startMeasure: range.startMeasure,
        lengthMeasures: range.lengthMeasures,
      })
    }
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
    const clipId = event.dataTransfer.getData('text/plain') || armedClipId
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
      {/* Contextual inspector bar for selected Phase or Chord block */}
      {!readOnly && (activePhase || activeChord) && (
        <div className="studio-inspector-bar">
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
            clearSelection()
          }
        }}
      >
        <div
          className="studio-timeline"
          style={{ minWidth: timelineWidth + 190 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              clearSelection()
            }
          }}
        >
          {/* Measure Ruler */}
          <div className="studio-lane-row studio-ruler-row" onClick={clearSelection}>
            <div className="studio-lane-header">
              <strong>Measures</strong>
            </div>
            <div className="studio-lane-grid" style={{ width: timelineWidth }}>
              {Array.from({ length: project.totalMeasures }, (_, m) => (
                <div
                  key={m}
                  className="studio-ruler-cell"
                  style={{ left: m * MEASURE_PX, width: MEASURE_PX }}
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
                  clearSelection()
                }
              }}
            >
              {project.phaseLane.map((phase) => (
                <button
                  key={phase.id}
                  type="button"
                  className={`studio-block studio-phase-block ${
                    selectedPhaseId === phase.id ? 'selected' : ''
                  } ${phase.kind === 'call-response' ? 'boss' : ''}`}
                  style={{
                    left: phase.startMeasure * MEASURE_PX + 1,
                    width: phase.lengthMeasures * MEASURE_PX - 2,
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedPhaseId(phase.id)
                    setSelectedChordId(null)
                    setSelectedPlacement(null)
                    onSelectClipTarget(null)
                  }}
                >
                  <span className="studio-block-title">{phase.title}</span>
                  <span className="studio-block-sub">
                    {phase.kind === 'call-response' ? 'Boss Echo' : 'Platformer'}
                  </span>
                </button>
              ))}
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
                  clearSelection()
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
              {project.chordLane.map((chord) => (
                <button
                  key={chord.id}
                  type="button"
                  className={`studio-block studio-chord-block ${
                    selectedChordId === chord.id ? 'selected' : ''
                  }`}
                  style={{
                    left: chord.startMeasure * MEASURE_PX + 1,
                    width: chord.lengthMeasures * MEASURE_PX - 2,
                    background: `${chord.color}33`,
                    borderColor: chord.color,
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedChordId(chord.id)
                    setSelectedPhaseId(null)
                    setSelectedPlacement(null)
                    onSelectClipTarget(null)
                  }}
                >
                  <span className="studio-block-title">{chord.symbol}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Per-Instrument Sequencer + Controller Lanes */}
          {project.instruments.map((inst) => {
            const track = project.tracks.find((t) => t.instrumentId === inst.id)
            const seqClips = track?.sequencerClips ?? []
            const ctrlClips = track?.controllerClips ?? []

            return (
              <div key={inst.id} className="studio-instrument-group">
                {/* Sequencer Lane */}
                <div className="studio-lane-row">
                  <div
                    className="studio-lane-header"
                    style={{ borderLeft: `3px solid ${inst.color}` }}
                  >
                    <div className="studio-lane-title-col">
                      <strong>{inst.name}</strong>
                      <span className="studio-lane-role">
                        {inst.kind === 'drums'
                          ? inst.role === 'player'
                            ? 'Player Drums'
                            : 'Backing Drums'
                          : 'Sequencer'}
                      </span>
                    </div>
                  </div>
                  <div
                    className="studio-lane-grid"
                    style={{ width: timelineWidth }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) =>
                      handleLaneDrop({ event: e, instrumentId: inst.id, lane: 'sequencer' })
                    }
                    onClick={(e) => {
                      if (e.target === e.currentTarget) {
                        clearSelection()
                      }
                    }}
                    onDoubleClick={(e) => {
                      if (e.target !== e.currentTarget || !armedClipId) {
                        return
                      }
                      const rect = e.currentTarget.getBoundingClientRect()
                      const m = Math.floor((e.clientX - rect.left) / MEASURE_PX)
                      placeClipAt({
                        instrumentId: inst.id,
                        lane: 'sequencer',
                        clipId: armedClipId,
                        startMeasure: m,
                      })
                    }}
                  >
                    {seqClips.map((pl) => {
                      const clip = clipById.get(pl.clipId)
                      const isSel =
                        selectedPlacement?.placementId === pl.id ||
                        (selectedClipTarget?.placementId === undefined &&
                          selectedClipTarget?.clipId === pl.clipId)
                      const loopCount = clip
                        ? Math.ceil(pl.lengthMeasures / Math.max(1, clip.lengthMeasures))
                        : 1

                      return (
                        <div
                          key={pl.id}
                          className={`studio-block studio-clip-block ${isSel ? 'selected' : ''}`}
                          style={{
                            left: pl.startMeasure * MEASURE_PX + 1,
                            width: pl.lengthMeasures * MEASURE_PX - 2,
                            background: `${clip?.color ?? inst.color}33`,
                            borderColor: clip?.color ?? inst.color,
                          }}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedPhaseId(null)
                            setSelectedChordId(null)
                            setSelectedPlacement({
                              instrumentId: inst.id,
                              lane: 'sequencer',
                              placementId: pl.id,
                            })
                            if (clip) {
                              onSelectClipTarget({
                                clipId: clip.id,
                                placementId: pl.id,
                                instrumentId: inst.id,
                                startMeasure: pl.startMeasure,
                                lengthMeasures: pl.lengthMeasures,
                              })
                            }
                          }}
                        >
                          <span className="studio-block-title">
                            {clip?.name ?? pl.clipId}
                            {loopCount > 1 ? ` ×${loopCount}` : ''}
                          </span>
                          {!readOnly && selectedPlacement?.placementId === pl.id && (
                            <div className="studio-clip-mini-actions">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updatePlacement({
                                    instrumentId: inst.id,
                                    lane: 'sequencer',
                                    placementId: pl.id,
                                    deltaStart: -1,
                                  })
                                }}
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updatePlacement({
                                    instrumentId: inst.id,
                                    lane: 'sequencer',
                                    placementId: pl.id,
                                    deltaStart: 1,
                                  })
                                }}
                              >
                                →
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updatePlacement({
                                    instrumentId: inst.id,
                                    lane: 'sequencer',
                                    placementId: pl.id,
                                    deltaLength: -1,
                                  })
                                }}
                              >
                                -
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updatePlacement({
                                    instrumentId: inst.id,
                                    lane: 'sequencer',
                                    placementId: pl.id,
                                    deltaLength: 1,
                                  })
                                }}
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updatePlacement({
                                    instrumentId: inst.id,
                                    lane: 'sequencer',
                                    placementId: pl.id,
                                    remove: true,
                                  })
                                }}
                              >
                                ×
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {playheadMeasure !== null && (
                      <div
                        className="studio-playhead"
                        style={{ left: playheadMeasure * MEASURE_PX }}
                      />
                    )}
                  </div>
                </div>

                {/* Controller Lane (for synth instruments) */}
                {inst.kind === 'synth' && (
                  <div className="studio-lane-row studio-controller-row">
                    <div
                      className="studio-lane-header studio-controller-header"
                      style={{ borderLeft: `3px solid ${inst.color}66` }}
                    >
                      <span className="studio-lane-role">↳ Controller</span>
                    </div>
                    <div
                      className="studio-lane-grid studio-controller-grid"
                      style={{ width: timelineWidth }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) =>
                        handleLaneDrop({
                          event: e,
                          instrumentId: inst.id,
                          lane: 'controller',
                        })
                      }
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          clearSelection()
                        }
                      }}
                      onDoubleClick={(e) => {
                        if (e.target !== e.currentTarget || !armedClipId) {
                          return
                        }
                        const rect = e.currentTarget.getBoundingClientRect()
                        const m = Math.floor((e.clientX - rect.left) / MEASURE_PX)
                        placeClipAt({
                          instrumentId: inst.id,
                          lane: 'controller',
                          clipId: armedClipId,
                          startMeasure: m,
                        })
                      }}
                    >
                      {ctrlClips.map((pl) => {
                        const clip = clipById.get(pl.clipId)
                        const isSel = selectedPlacement?.placementId === pl.id
                        return (
                          <div
                            key={pl.id}
                            className={`studio-block studio-ctrl-block ${isSel ? 'selected' : ''}`}
                            style={{
                              left: pl.startMeasure * MEASURE_PX + 1,
                              width: pl.lengthMeasures * MEASURE_PX - 2,
                              borderColor: clip?.color ?? '#facc15',
                            }}
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedPhaseId(null)
                              setSelectedChordId(null)
                              setSelectedPlacement({
                                instrumentId: inst.id,
                                lane: 'controller',
                                placementId: pl.id,
                              })
                              if (clip) {
                                onSelectClipTarget({
                                  clipId: clip.id,
                                  placementId: pl.id,
                                  instrumentId: inst.id,
                                  startMeasure: pl.startMeasure,
                                  lengthMeasures: pl.lengthMeasures,
                                })
                              }
                            }}
                          >
                            <span className="studio-block-title">
                              {clip?.name ?? pl.clipId}
                            </span>
                            {!readOnly && isSel && (
                              <div className="studio-clip-mini-actions">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    updatePlacement({
                                      instrumentId: inst.id,
                                      lane: 'controller',
                                      placementId: pl.id,
                                      deltaStart: -1,
                                    })
                                  }}
                                >
                                  ←
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    updatePlacement({
                                      instrumentId: inst.id,
                                      lane: 'controller',
                                      placementId: pl.id,
                                      deltaStart: 1,
                                    })
                                  }}
                                >
                                  →
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    updatePlacement({
                                      instrumentId: inst.id,
                                      lane: 'controller',
                                      placementId: pl.id,
                                      remove: true,
                                    })
                                  }}
                                >
                                  ×
                                </button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
