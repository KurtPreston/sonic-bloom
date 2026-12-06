import type { DragEvent, PointerEvent as ReactPointerEvent } from 'react'
import type {
  AuditionClipTarget,
  ClipPlacement,
  ControllerPlacement,
  SongClip,
  SongInstrument,
} from '../../song'

export const MEASURE_PX = 64

export interface DragPreview {
  readonly instrumentId: string
  readonly lane: 'sequencer' | 'controller'
  readonly clipId: string
  readonly startMeasure: number
  readonly lengthMeasures: number
}

export interface PlacementGesture {
  readonly instrumentId: string
  readonly lane: 'sequencer' | 'controller'
  readonly placementId: string
  readonly clipId: string
  readonly mode: 'move' | 'resize-left' | 'resize-right'
  readonly originClientX: number
  readonly origStart: number
  readonly origLength: number
  readonly currentStart: number
  readonly currentLength: number
}

interface InstrumentLaneRowProps {
  readonly instrument: SongInstrument
  readonly sequencerClips: readonly ClipPlacement[]
  readonly controllerClips: readonly ControllerPlacement[]
  readonly clipById: ReadonlyMap<string, SongClip>
  readonly totalMeasures: number
  readonly measurePx: number
  readonly readOnly: boolean
  readonly armedClipId: string | null
  readonly canPlaceSequencer: boolean
  readonly canPlaceController: boolean
  readonly selectedPlacementId: string | null
  readonly selectedClipTarget: AuditionClipTarget | null
  readonly playheadMeasure: number | null
  readonly dragPreview: DragPreview | null
  readonly activeGesture: PlacementGesture | null
  readonly onClearSelection: () => void
  readonly onSelectPlacement: (params: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
    readonly target: AuditionClipTarget | null
  }) => void
  readonly onLaneDragOver: (params: {
    readonly event: DragEvent<HTMLDivElement>
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
  }) => void
  readonly onLaneDrop: (params: {
    readonly event: DragEvent<HTMLDivElement>
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
  }) => void
  readonly onPlaceArmedClip: (params: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly startMeasure: number
  }) => void
  readonly onStartGesture: (params: {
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
  }) => void
  readonly onRemovePlacement: (params: {
    readonly instrumentId: string
    readonly lane: 'sequencer' | 'controller'
    readonly placementId: string
  }) => void
}

// Renders one instrument's Sequencer lane and (for synths) Controller lane with drag preview and edge-resize
export function InstrumentLaneRow({
  instrument,
  sequencerClips,
  controllerClips,
  clipById,
  totalMeasures,
  measurePx,
  readOnly,
  armedClipId,
  canPlaceSequencer,
  canPlaceController,
  selectedPlacementId,
  selectedClipTarget,
  playheadMeasure,
  dragPreview,
  activeGesture,
  onClearSelection,
  onSelectPlacement,
  onLaneDragOver,
  onLaneDrop,
  onPlaceArmedClip,
  onStartGesture,
  onRemovePlacement,
}: InstrumentLaneRowProps) {
  const timelineWidth = totalMeasures * measurePx

  // Render a single placed clip block with move drag and left/right loop-resize handles
  const renderPlacementBlock = ({
    placement,
    lane,
  }: {
    readonly placement: {
      readonly id: string
      readonly clipId: string
      readonly startMeasure: number
      readonly lengthMeasures: number
    }
    readonly lane: 'sequencer' | 'controller'
  }) => {
    const clip = clipById.get(placement.clipId)
    const isGesturing = activeGesture?.placementId === placement.id
    const startMeasure = isGesturing ? activeGesture.currentStart : placement.startMeasure
    const lengthMeasures = isGesturing ? activeGesture.currentLength : placement.lengthMeasures
    const isSel =
      selectedPlacementId === placement.id ||
      (lane === 'sequencer' &&
        selectedClipTarget?.placementId === undefined &&
        selectedClipTarget?.clipId === placement.clipId)
    const loopCount = clip
      ? Math.ceil(lengthMeasures / Math.max(1, clip.lengthMeasures))
      : 1

    const blockStyle =
      lane === 'controller'
        ? {
            left: startMeasure * measurePx + 1,
            width: lengthMeasures * measurePx - 2,
            borderColor: clip?.color ?? '#facc15',
          }
        : {
            left: startMeasure * measurePx + 1,
            width: lengthMeasures * measurePx - 2,
            background: `${clip?.color ?? instrument.color}33`,
            borderColor: clip?.color ?? instrument.color,
          }

    return (
      <div
        key={placement.id}
        className={`studio-block ${
          lane === 'controller' ? 'studio-ctrl-block' : 'studio-clip-block'
        } ${isSel ? 'selected' : ''} ${isGesturing ? 'gesturing' : ''}`}
        style={blockStyle}
        onPointerDown={(e) => {
          if (readOnly || e.button !== 0) {
            return
          }
          e.stopPropagation()
          onStartGesture({
            event: e,
            instrumentId: instrument.id,
            lane,
            placement,
            mode: 'move',
          })
        }}
        onClick={(e) => {
          e.stopPropagation()
          onSelectPlacement({
            instrumentId: instrument.id,
            lane,
            placementId: placement.id,
            target: clip
              ? {
                  kind: 'clip',
                  clipId: clip.id,
                  placementId: placement.id,
                  instrumentId: instrument.id,
                  startMeasure,
                  lengthMeasures,
                }
              : null,
          })
        }}
      >
        {/* Left loop-resize handle */}
        {!readOnly && (
          <div
            className="studio-resize-handle left"
            title="Drag left edge to resize (loops clip)"
            onPointerDown={(e) => {
              if (e.button !== 0) {
                return
              }
              e.stopPropagation()
              onStartGesture({
                event: e,
                instrumentId: instrument.id,
                lane,
                placement,
                mode: 'resize-left',
              })
            }}
            onClick={(e) => e.stopPropagation()}
          />
        )}

        <span className="studio-block-title">
          {clip?.name ?? placement.clipId}
          {lane === 'sequencer' && loopCount > 1 ? ` ×${loopCount}` : ''}
        </span>

        {!readOnly && selectedPlacementId === placement.id && (
          <div className="studio-clip-mini-actions">
            <button
              type="button"
              title="Remove clip placement"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onRemovePlacement({
                  instrumentId: instrument.id,
                  lane,
                  placementId: placement.id,
                })
              }}
            >
              ×
            </button>
          </div>
        )}

        {/* Right loop-resize handle */}
        {!readOnly && (
          <div
            className="studio-resize-handle right"
            title="Drag right edge to resize (loops clip)"
            onPointerDown={(e) => {
              if (e.button !== 0) {
                return
              }
              e.stopPropagation()
              onStartGesture({
                event: e,
                instrumentId: instrument.id,
                lane,
                placement,
                mode: 'resize-right',
              })
            }}
            onClick={(e) => e.stopPropagation()}
          />
        )}
      </div>
    )
  }

  // Render translucent ghost clip while dragging from Clip Library over this lane
  const renderDragPreview = (lane: 'sequencer' | 'controller') => {
    if (
      !dragPreview ||
      dragPreview.instrumentId !== instrument.id ||
      dragPreview.lane !== lane
    ) {
      return null
    }
    const clip = clipById.get(dragPreview.clipId)
    if (!clip) {
      return null
    }
    return (
      <div
        className={`studio-block studio-drag-preview ${
          lane === 'controller' ? 'studio-ctrl-block' : 'studio-clip-block'
        }`}
        style={{
          left: dragPreview.startMeasure * measurePx + 1,
          width: dragPreview.lengthMeasures * measurePx - 2,
          background: `${clip.color}44`,
          borderColor: clip.color,
        }}
      >
        <span className="studio-block-title">{clip.name}</span>
      </div>
    )
  }

  return (
    <div className="studio-instrument-group">
      {/* Sequencer Lane */}
      <div className="studio-lane-row">
        <div
          className="studio-lane-header"
          style={{ borderLeft: `3px solid ${instrument.color}` }}
        >
          <div className="studio-lane-title-col">
            <strong>{instrument.name}</strong>
            <span className="studio-lane-role">
              {instrument.kind === 'drums'
                ? instrument.role === 'player'
                  ? 'Player Drums'
                  : 'Backing Drums'
                : 'Sequencer'}
            </span>
          </div>
        </div>
        <div
          className={`studio-lane-grid ${canPlaceSequencer ? 'place-ready' : ''}`}
          style={{ width: timelineWidth, backgroundSize: `${measurePx}px 100%` }}
          onDragOver={(e) =>
            onLaneDragOver({ event: e, instrumentId: instrument.id, lane: 'sequencer' })
          }
          onDrop={(e) =>
            onLaneDrop({ event: e, instrumentId: instrument.id, lane: 'sequencer' })
          }
          onClick={(e) => {
            if (e.target !== e.currentTarget) {
              return
            }
            if (!readOnly && canPlaceSequencer && armedClipId) {
              const rect = e.currentTarget.getBoundingClientRect()
              const m = Math.floor((e.clientX - rect.left) / measurePx)
              onPlaceArmedClip({
                instrumentId: instrument.id,
                lane: 'sequencer',
                startMeasure: m,
              })
              return
            }
            onClearSelection()
          }}
        >
          {sequencerClips.map((placement) =>
            renderPlacementBlock({ placement, lane: 'sequencer' }),
          )}
          {renderDragPreview('sequencer')}
          {playheadMeasure !== null && (
            <div
              className="studio-playhead"
              style={{ left: playheadMeasure * measurePx }}
            />
          )}
        </div>
      </div>

      {/* Controller Lane (for synth instruments) */}
      {instrument.kind === 'synth' && (
        <div className="studio-lane-row studio-controller-row">
          <div
            className="studio-lane-header studio-controller-header"
            style={{ borderLeft: `3px solid ${instrument.color}66` }}
          >
            <span className="studio-lane-role">↳ Controller</span>
          </div>
          <div
            className={`studio-lane-grid studio-controller-grid ${canPlaceController ? 'place-ready' : ''}`}
            style={{ width: timelineWidth, backgroundSize: `${measurePx}px 100%` }}
            onDragOver={(e) =>
              onLaneDragOver({ event: e, instrumentId: instrument.id, lane: 'controller' })
            }
            onDrop={(e) =>
              onLaneDrop({ event: e, instrumentId: instrument.id, lane: 'controller' })
            }
            onClick={(e) => {
              if (e.target !== e.currentTarget) {
                return
              }
              if (!readOnly && canPlaceController && armedClipId) {
                const rect = e.currentTarget.getBoundingClientRect()
                const m = Math.floor((e.clientX - rect.left) / measurePx)
                onPlaceArmedClip({
                  instrumentId: instrument.id,
                  lane: 'controller',
                  startMeasure: m,
                })
                return
              }
              onClearSelection()
            }}
          >
            {controllerClips.map((placement) =>
              renderPlacementBlock({ placement, lane: 'controller' }),
            )}
            {renderDragPreview('controller')}
          </div>
        </div>
      )}
    </div>
  )
}
