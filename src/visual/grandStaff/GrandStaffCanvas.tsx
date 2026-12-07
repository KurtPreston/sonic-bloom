import { useEffect, useMemo, useRef } from 'react'
import type { SectionInstrumentStream, SongSection } from '../../music-core'
import { CLEF_WIDTH, type ActiveHand, renderGrandStaff } from './renderer'
import { layoutGrandStaff, type NoteJudgmentState } from './layout'

export interface GrandStaffCanvasProps {
  readonly section: SongSection
  readonly stream?: SectionInstrumentStream
  readonly beatsPerMeasure?: number
  readonly width?: number
  readonly height?: number
  readonly judgments?: Readonly<Record<string, NoteJudgmentState>>
  readonly activeHand?: ActiveHand
  readonly chunk?: { readonly startMeasure: number; readonly endMeasure: number }
  readonly pressedMidi?: readonly number[]
  // Static playhead position, or a getter polled every animation frame for live playback
  readonly playheadBeat?: number | null
  readonly getPlayheadBeat?: () => number | null
  readonly className?: string
}

export function GrandStaffCanvas({
  section,
  stream,
  beatsPerMeasure = 4,
  width = 960,
  height = 300,
  judgments,
  activeHand = 'both',
  chunk,
  pressedMidi,
  playheadBeat = null,
  getPlayheadBeat,
  className,
}: GrandStaffCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const layout = useMemo(
    () =>
      layoutGrandStaff({
        notes: stream?.pitched ?? [],
        chords: section.chords,
        beatsPerMeasure,
        totalBeats: section.totalBeats,
        left: CLEF_WIDTH + 28,
        right: width - 16,
        chunk,
      }),
    [stream, section.chords, section.totalBeats, beatsPerMeasure, width, chunk],
  )

  // Redraw every frame while a live playhead getter is supplied, otherwise only on prop change
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) {
      return undefined
    }
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const draw = (): void => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      renderGrandStaff(ctx, {
        layout,
        width,
        height,
        judgments,
        activeHand,
        pressedMidi,
        playheadBeat: getPlayheadBeat ? getPlayheadBeat() : playheadBeat,
      })
    }
    draw()
    if (!getPlayheadBeat) {
      return undefined
    }
    let frame = requestAnimationFrame(function tick() {
      draw()
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [layout, width, height, judgments, activeHand, pressedMidi, playheadBeat, getPlayheadBeat])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width, height, borderRadius: 8, border: '1px solid #26324d', display: 'block' }}
      role="img"
      aria-label={`Grand staff for ${section.title}`}
    />
  )
}
