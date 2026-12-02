import type { SectionRun } from '../../music-core'

// Draw glowing Section Gate Arch at the end of the active section
export function renderSectionGate({
  ctx,
  activeRun,
  gateX,
  groundY,
  width,
}: {
  ctx: CanvasRenderingContext2D
  activeRun: SectionRun
  gateX: number
  groundY: number
  width: number
}): void {
  if (gateX >= -40 && gateX <= width + 40) {
    const requiredHits = Math.ceil(
      activeRun.totalExpected * activeRun.section.passThreshold,
    )
    const passingNow = activeRun.hits >= requiredHits
    const gateColor = passingNow ? '#34d399' : '#fbbf24'

    ctx.save()
    ctx.strokeStyle = gateColor
    ctx.lineWidth = 3
    ctx.globalAlpha = 0.85
    ctx.setLineDash([8, 6])
    ctx.beginPath()
    ctx.moveTo(gateX, 145)
    ctx.lineTo(gateX, groundY)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = gateColor
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    const gateLabel = passingNow
      ? `PASSING ✓ (${activeRun.hits}/${activeRun.totalExpected})`
      : `GATE · ${activeRun.hits}/${requiredHits} TO ADVANCE`
    ctx.fillText(gateLabel, gateX, 136)
    ctx.restore()
  }
}
